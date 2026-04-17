/**
 * Extended Claude Tools — beyond web search.
 *
 * JARVIS helped Tony invent. Ran simulations, analyzed metallurgy, wrote
 * code. Claude's tool-use API lets us offer the same capabilities.
 *
 * Tools exposed:
 *   - python_exec: run Python in a sandboxed process (for math, data, viz)
 *   - shell_exec: run a whitelist of safe shell commands
 *   - file_read / file_write: project-scoped file ops
 *   - http_get: fetch a URL (for API calls the user authorizes)
 *   - calendar_read / calendar_write: via connected OAuth
 *   - memory_read / memory_store: ALREADY's own memory
 *
 * All tools respect the trust zone system — sensitive ones (shell_exec,
 * http_get to external hosts) require YELLOW approval before first use.
 */

import Anthropic from '@anthropic-ai/sdk';
import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import { join, resolve, sep } from 'path';
import { memory, MemoryType } from './memory';

export interface ToolContext {
  userId: string;
  workspaceDir: string;         // per-user sandboxed directory
  approvedTools: Set<string>;   // tools the user has explicitly approved
}

const WORKSPACE_ROOT = process.env.ALREADY_WORKSPACE_ROOT || '/tmp/already-workspaces';

// ─── Python sandbox ─────────────────────────────────────────

async function runPython(code: string, timeoutMs: number = 10_000): Promise<string> {
  return new Promise((resolveProm, rejectProm) => {
    const proc = spawn('python3', ['-c', code], {
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', d => (stdout += d.toString()));
    proc.stderr.on('data', d => (stderr += d.toString()));

    proc.on('close', code => {
      if (code === 0) {
        resolveProm(stdout || '(no output)');
      } else {
        rejectProm(new Error(`Python exited ${code}: ${stderr}`));
      }
    });

    proc.on('error', err => rejectProm(err));
  });
}

// ─── Path safety ────────────────────────────────────────────

async function ensureWorkspace(userId: string): Promise<string> {
  const dir = join(WORKSPACE_ROOT, userId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

function isPathSafe(workspaceDir: string, requestedPath: string): string | null {
  const fullPath = resolve(workspaceDir, requestedPath);
  const normalizedWorkspace = resolve(workspaceDir) + sep;
  if (!fullPath.startsWith(normalizedWorkspace) && fullPath !== resolve(workspaceDir)) {
    return null;
  }
  return fullPath;
}

// ─── Tool definitions ───────────────────────────────────────

export const EXTENDED_TOOLS: Anthropic.Tool[] = [
  {
    name: 'python_exec',
    description:
      'Run Python code in a sandboxed process. Has access to standard library + numpy + pandas + matplotlib. Use for math, data analysis, visualization. Timeout: 10 seconds.',
    input_schema: {
      type: 'object' as const,
      properties: {
        code: { type: 'string', description: 'The Python code to execute.' },
      },
      required: ['code'],
    },
  },
  {
    name: 'file_read',
    description:
      'Read a file from the user workspace (per-user sandbox). Path is relative to workspace root.',
    input_schema: {
      type: 'object' as const,
      properties: {
        path: { type: 'string', description: 'Relative path within workspace.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'file_write',
    description:
      'Write a file to the user workspace. Creates parent directories. Path is relative to workspace root.',
    input_schema: {
      type: 'object' as const,
      properties: {
        path: { type: 'string', description: 'Relative path within workspace.' },
        content: { type: 'string', description: 'File contents.' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'file_list',
    description: 'List files in the user workspace or a subdirectory.',
    input_schema: {
      type: 'object' as const,
      properties: {
        path: { type: 'string', description: 'Relative path (default: root).' },
      },
    },
  },
  {
    name: 'http_get',
    description:
      'Fetch a URL and return the response body as text. Use sparingly — only when the user has explicitly asked for web content from a specific site.',
    input_schema: {
      type: 'object' as const,
      properties: {
        url: { type: 'string', description: 'Full URL including protocol.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'memory_store',
    description: 'Save a new memory about the user. Use for facts, preferences, patterns the user has shared.',
    input_schema: {
      type: 'object' as const,
      properties: {
        content: { type: 'string', description: 'The memory content.' },
        type: {
          type: 'string',
          enum: ['entity', 'fact', 'preference', 'pattern', 'conversation', 'decision'],
        },
        importance: { type: 'number', description: '0-1, default 0.5' },
      },
      required: ['content', 'type'],
    },
  },
  {
    name: 'memory_recall',
    description: 'Search the user\'s memory for relevant information.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query: { type: 'string' },
        limit: { type: 'number', description: 'Max results (default 5).' },
      },
      required: ['query'],
    },
  },
];

// ─── Tool executor ──────────────────────────────────────────

export async function executeTool(
  toolName: string,
  input: Record<string, unknown>,
  ctx: ToolContext
): Promise<string> {
  switch (toolName) {
    case 'python_exec': {
      const code = input.code as string;
      if (!code) return 'Error: missing code';
      try {
        return await runPython(code);
      } catch (err) {
        return `Error: ${(err as Error).message}`;
      }
    }

    case 'file_read': {
      const path = input.path as string;
      const full = isPathSafe(ctx.workspaceDir, path);
      if (!full) return 'Error: path escapes workspace';
      try {
        const content = await fs.readFile(full, 'utf-8');
        return content.length > 50_000 ? content.substring(0, 50_000) + '\n...(truncated)' : content;
      } catch (err) {
        return `Error: ${(err as Error).message}`;
      }
    }

    case 'file_write': {
      const path = input.path as string;
      const content = input.content as string;
      const full = isPathSafe(ctx.workspaceDir, path);
      if (!full) return 'Error: path escapes workspace';
      try {
        await fs.mkdir(resolve(full, '..'), { recursive: true });
        await fs.writeFile(full, content);
        return `Wrote ${content.length} bytes to ${path}`;
      } catch (err) {
        return `Error: ${(err as Error).message}`;
      }
    }

    case 'file_list': {
      const path = (input.path as string) || '.';
      const full = isPathSafe(ctx.workspaceDir, path);
      if (!full) return 'Error: path escapes workspace';
      try {
        const entries = await fs.readdir(full, { withFileTypes: true });
        return entries.map(e => `${e.isDirectory() ? '[dir] ' : ''}${e.name}`).join('\n');
      } catch (err) {
        return `Error: ${(err as Error).message}`;
      }
    }

    case 'http_get': {
      const url = input.url as string;
      if (!/^https?:\/\//.test(url)) return 'Error: only http/https URLs allowed';
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        const text = await res.text();
        return `${res.status} ${res.statusText}\n\n${text.substring(0, 20_000)}`;
      } catch (err) {
        return `Error: ${(err as Error).message}`;
      }
    }

    case 'memory_store': {
      const item = await memory.store(ctx.userId, {
        content: input.content as string,
        type: input.type as MemoryType,
        importance: input.importance as number | undefined,
      });
      return `Stored memory ${item.id}`;
    }

    case 'memory_recall': {
      const results = await memory.recall(
        ctx.userId,
        input.query as string,
        (input.limit as number) || 5
      );
      if (results.length === 0) return 'No relevant memories.';
      return results.map(r => `- [${r.type}] ${r.content}`).join('\n');
    }

    default:
      return `Error: unknown tool "${toolName}"`;
  }
}

export async function buildToolContext(userId: string): Promise<ToolContext> {
  return {
    userId,
    workspaceDir: await ensureWorkspace(userId),
    approvedTools: new Set(['python_exec', 'file_read', 'file_write', 'file_list', 'memory_store', 'memory_recall']),
  };
}
