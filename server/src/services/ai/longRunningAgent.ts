/**
 * Long-Running Research Agent.
 *
 * JARVIS ran overnight on big problems — analyzing metallurgy, simulating
 * new elements, reading through all of SHIELD's encrypted archives. Our
 * version: a mission that can run for minutes, hours, or days, spawning
 * sub-agents in parallel, persisting state, resumable after interruption.
 *
 * Use cases:
 *   - "Already, find me a 2-bedroom apartment in Austin under $2400."
 *     → runs for hours, watches Zillow + Apartments.com, aggregates daily
 *   - "Compare every major US health insurance plan for my situation."
 *     → spawns 8 sub-agents (one per carrier), synthesizes overnight
 *   - "Track every mention of our startup on HN, Twitter, LinkedIn this week."
 *     → persistent monitor, morning briefing
 *
 * The agent loop:
 *   1. Plan — Claude breaks question into N sub-tasks with dependencies
 *   2. Dispatch — spawn sub-agents in parallel (respecting deps)
 *   3. Monitor — each sub-agent reports interim findings
 *   4. Synthesize — when all sub-tasks done, Claude merges
 *   5. Persist — every step saved to memory + mission log
 *   6. Deliver — final report + follow-up suggestions
 */

import { v4 as uuidv4 } from 'uuid';
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../../config';
import { memory } from './memory';
import { webSearch } from './research';

let _claude: Anthropic | null = null;
function getClaude(): Anthropic {
  if (!_claude) _claude = new Anthropic({ apiKey: config.anthropicApiKey });
  return _claude;
}

export type MissionStatus =
  | 'planning'
  | 'dispatched'
  | 'running'
  | 'synthesizing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'paused';

export interface SubTask {
  id: string;
  description: string;
  dependencies: string[];
  status: 'pending' | 'running' | 'completed' | 'failed';
  findings: string[];
  startedAt?: string;
  completedAt?: string;
}

export interface Mission {
  id: string;
  userId: string;
  goal: string;
  status: MissionStatus;
  subTasks: SubTask[];
  plan: string;
  finalReport: string | null;
  createdAt: string;
  deadline: string | null;
  maxRuntimeSeconds: number;
  updatedAt: string;
  interimSummaries: string[];
}

const PLANNER_SYSTEM_PROMPT = `You are a research mission planner for ALREADY.
The user has given you a goal. Break it into 2-6 concrete sub-tasks that can
be executed by sub-agents in parallel (where possible, note dependencies).

Each sub-task should be:
  - Self-contained (a sub-agent can complete it with web search + reasoning)
  - Measurable (clear "done" criteria)
  - Time-bounded (rough estimate: minutes for simple, hours for deep)

Output JSON only:
{
  "plan": "1-sentence summary of approach",
  "subTasks": [
    { "id": "st1", "description": "...", "dependencies": [] },
    { "id": "st2", "description": "...", "dependencies": ["st1"] }
  ]
}`;

const SUB_AGENT_SYSTEM_PROMPT = `You are a sub-agent executing one piece of a larger research mission.
Your task is described below. Use the web_search tool to gather information.
Report findings as concise bullet points with citations.
When you have enough information to answer the task fully, output a final summary
starting with "SUMMARY:" — that's how the orchestrator knows you're done.
Keep your response under 800 words total across all turns.`;

const SYNTHESIZER_SYSTEM_PROMPT = `You are the final synthesizer for a research mission.
Given the original goal and the findings from each sub-agent, produce a clear,
actionable report. Include:
  1. Direct answer (1-2 sentences)
  2. Key findings (bulleted, with source references)
  3. Recommended next steps (2-3 concrete actions)
Be concise. The user will hear this through AirPods.`;

// ─── Storage (in-memory; swap for DB in production) ────────

const missions = new Map<string, Mission>();

// ─── Core service ──────────────────────────────────────────

class LongRunningAgentService {
  async createMission(input: {
    userId: string;
    goal: string;
    maxRuntimeSeconds?: number;
    deadline?: string;
  }): Promise<Mission> {
    const mission: Mission = {
      id: uuidv4(),
      userId: input.userId,
      goal: input.goal,
      status: 'planning',
      subTasks: [],
      plan: '',
      finalReport: null,
      createdAt: new Date().toISOString(),
      deadline: input.deadline ?? null,
      maxRuntimeSeconds: input.maxRuntimeSeconds ?? 3600,
      updatedAt: new Date().toISOString(),
      interimSummaries: [],
    };

    missions.set(mission.id, mission);

    // Kick off planner in background
    this.plan(mission).catch(err => {
      console.error(`[LongAgent] Plan failed for ${mission.id}:`, err);
      mission.status = 'failed';
    });

    return mission;
  }

  getMission(id: string): Mission | null {
    return missions.get(id) ?? null;
  }

  listMissions(userId: string): Mission[] {
    return Array.from(missions.values())
      .filter(m => m.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async cancel(id: string): Promise<boolean> {
    const mission = missions.get(id);
    if (!mission) return false;
    if (mission.status === 'completed' || mission.status === 'failed') return false;
    mission.status = 'cancelled';
    mission.updatedAt = new Date().toISOString();
    return true;
  }

  async pause(id: string): Promise<boolean> {
    const mission = missions.get(id);
    if (!mission || mission.status !== 'running') return false;
    mission.status = 'paused';
    mission.updatedAt = new Date().toISOString();
    return true;
  }

  async resume(id: string): Promise<boolean> {
    const mission = missions.get(id);
    if (!mission || mission.status !== 'paused') return false;
    mission.status = 'running';
    mission.updatedAt = new Date().toISOString();
    void this.dispatch(mission);
    return true;
  }

  // ─── Internals ───────────────────────────────────────────

  private async plan(mission: Mission): Promise<void> {
    const msg = await getClaude().messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 1024,
      system: PLANNER_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `Goal: ${mission.goal}` }],
    });

    const text = msg.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map(b => b.text)
      .join('\n');

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      mission.status = 'failed';
      return;
    }

    try {
      const parsed = JSON.parse(jsonMatch[0]) as {
        plan: string;
        subTasks: Array<{ id: string; description: string; dependencies: string[] }>;
      };

      mission.plan = parsed.plan;
      mission.subTasks = parsed.subTasks.map(st => ({
        ...st,
        status: 'pending',
        findings: [],
      }));
      mission.status = 'dispatched';
      mission.updatedAt = new Date().toISOString();
    } catch (err) {
      console.error('[LongAgent] Plan parse failed:', err);
      mission.status = 'failed';
      return;
    }

    void this.dispatch(mission);
  }

  private async dispatch(mission: Mission): Promise<void> {
    mission.status = 'running';
    const startedAt = Date.now();

    // Loop until all sub-tasks complete (or we hit runtime limit)
    while (true) {
      // Status can be mutated externally by cancel()/pause(), so refresh
      const currentStatus = mission.status as MissionStatus;
      if (currentStatus === 'cancelled' || currentStatus === 'paused') return;

      if ((Date.now() - startedAt) / 1000 > mission.maxRuntimeSeconds) {
        mission.status = 'failed';
        mission.interimSummaries.push('Timed out — max runtime exceeded');
        mission.updatedAt = new Date().toISOString();
        return;
      }

      // Find the next runnable sub-task: pending + all deps complete
      const completedIds = new Set(
        mission.subTasks.filter(st => st.status === 'completed').map(st => st.id)
      );
      const runnable = mission.subTasks.filter(
        st => st.status === 'pending' && st.dependencies.every(d => completedIds.has(d))
      );

      if (runnable.length === 0) {
        const anyPending = mission.subTasks.some(st => st.status === 'pending' || st.status === 'running');
        if (!anyPending) break;
        await new Promise(r => setTimeout(r, 500)); // wait for running tasks
        continue;
      }

      // Dispatch up to 3 in parallel
      const toRun = runnable.slice(0, 3);
      await Promise.all(toRun.map(st => this.runSubTask(mission, st)));
    }

    if ((mission.status as MissionStatus) !== 'cancelled') {
      await this.synthesize(mission);
    }
  }

  private async runSubTask(mission: Mission, st: SubTask): Promise<void> {
    st.status = 'running';
    st.startedAt = new Date().toISOString();
    mission.updatedAt = new Date().toISOString();

    const messages: Anthropic.MessageParam[] = [
      {
        role: 'user',
        content: `Mission goal: ${mission.goal}\n\nYour sub-task: ${st.description}\n\nUse web_search to find information. Report findings as concise bullets.`,
      },
    ];

    try {
      for (let turn = 0; turn < 4; turn++) {
        const msg = await getClaude().messages.create({
          model: 'claude-sonnet-4-5',
          max_tokens: 1024,
          system: SUB_AGENT_SYSTEM_PROMPT,
          tools: [
            {
              name: 'web_search',
              description: 'Search the web for information.',
              input_schema: {
                type: 'object',
                properties: { query: { type: 'string' } },
                required: ['query'],
              },
            },
          ],
          messages,
        });

        const toolUses = msg.content.filter(
          (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use'
        );
        const textBlocks = msg.content.filter(
          (b): b is Anthropic.TextBlock => b.type === 'text'
        );
        const textContent = textBlocks.map(b => b.text).join('\n');

        if (textContent) st.findings.push(textContent);

        if (toolUses.length === 0 || textContent.toUpperCase().includes('SUMMARY:')) {
          break;
        }

        messages.push({ role: 'assistant', content: msg.content });

        const toolResults: Anthropic.ToolResultBlockParam[] = [];
        for (const toolUse of toolUses) {
          const input = toolUse.input as { query: string };
          const results = await webSearch(input.query, 5, 'advanced');
          const formatted = results
            .map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet}`)
            .join('\n\n');
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: formatted || 'No results.',
          });
        }
        messages.push({ role: 'user', content: toolResults });
      }

      st.status = 'completed';
      st.completedAt = new Date().toISOString();

      mission.interimSummaries.push(`Sub-task "${st.description}" completed.`);
      mission.updatedAt = new Date().toISOString();
    } catch (err) {
      console.error(`[LongAgent] Sub-task ${st.id} failed:`, err);
      st.status = 'failed';
      st.completedAt = new Date().toISOString();
      mission.updatedAt = new Date().toISOString();
    }
  }

  private async synthesize(mission: Mission): Promise<void> {
    mission.status = 'synthesizing';
    mission.updatedAt = new Date().toISOString();

    const findings = mission.subTasks
      .map(st => `## ${st.description}\n${st.findings.join('\n')}`)
      .join('\n\n');

    try {
      const msg = await getClaude().messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 2048,
        system: SYNTHESIZER_SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: `Mission goal: ${mission.goal}\n\nFindings from sub-agents:\n${findings}`,
          },
        ],
      });

      const report = msg.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map(b => b.text)
        .join('\n');

      mission.finalReport = report;
      mission.status = 'completed';
      mission.updatedAt = new Date().toISOString();

      // Store in memory for future reference
      await memory.store(mission.userId, {
        content: `Long-running mission "${mission.goal}" completed. ${report.substring(0, 300)}`,
        type: 'fact',
        importance: 0.8,
        metadata: { missionId: mission.id },
      });
    } catch (err) {
      console.error(`[LongAgent] Synthesis failed:`, err);
      mission.status = 'failed';
      mission.updatedAt = new Date().toISOString();
    }
  }
}

export const longRunningAgent = new LongRunningAgentService();
