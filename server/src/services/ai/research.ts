/**
 * Research Mode — deep multi-step investigation.
 *
 * "Already, research the latest SEC crypto regulations and summarize the
 * implications for my ESX filing."
 *
 * Multi-step reasoning loop:
 *   1. Planner: Claude breaks the question into sub-questions
 *   2. Searcher: for each sub-question, call webSearch (Tavily → Brave → mock)
 *   3. Reader: pass results back to Claude
 *   4. Synthesizer: Claude merges into a coherent answer with citations
 *   5. Narrator: output optimized for TTS if requested
 */

import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../../config';
import { memory } from './memory';

const router = Router();

let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: config.anthropicApiKey });
  }
  return _client;
}

const RESEARCH_SYSTEM_PROMPT = `You are ALREADY's research specialist. Your job is deep, accurate investigation.

## Methodology
1. Break the user's question into 2-5 concrete sub-questions.
2. Use the web_search tool for each sub-question.
3. Read sources critically — prefer primary sources, official documents, recent dates.
4. Synthesize findings into a coherent brief. Cite sources inline.
5. End with "Key takeaways" — 3-5 bullets the user can act on.

## Output Format
- Lead with the answer (1-2 sentences).
- Supporting evidence with citations [1], [2].
- Key takeaways as bullets.
- Sources list at the end.

## When Uncertain
- Say what you don't know. Never fabricate.
- Flag conflicting sources explicitly.
- Note the date of information if it matters.

## Speak, Don't Write
The user is hearing this through AirPods. Use short sentences, natural rhythm.
No markdown tables. No long URLs spoken aloud.
If you must reference a source, say "according to the SEC's April 2026 guidance".`;

const RESEARCH_TOOLS: Anthropic.Tool[] = [
  {
    name: 'web_search',
    description:
      'Search the web for up-to-date information. Returns top results with titles, URLs, and snippets.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query: { type: 'string', description: 'The search query. Be specific.' },
        max_results: { type: 'number', description: 'How many results to return (default 5, max 10).' },
        search_depth: {
          type: 'string',
          enum: ['basic', 'advanced'],
          description: 'Tavily-only: advanced extracts more content per result but costs more.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_memory',
    description: 'Retrieve relevant memories about the user for this research task.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query: { type: 'string', description: 'What to look up in user memory.' },
      },
      required: ['query'],
    },
  },
];

// ─── Web search with graceful fallback chain ────────────────

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
  score?: number;
  source: 'tavily' | 'brave' | 'mock';
}

interface TavilyResponse {
  results: Array<{
    title: string;
    url: string;
    content: string;
    score?: number;
    published_date?: string;
  }>;
  answer?: string;
}

interface BraveResponse {
  web?: {
    results: Array<{
      title: string;
      url: string;
      description: string;
      page_age?: string;
    }>;
  };
}

async function searchTavily(
  query: string,
  maxResults: number,
  searchDepth: 'basic' | 'advanced'
): Promise<SearchResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error('TAVILY_API_KEY not set');

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: Math.min(Math.max(maxResults, 1), 10),
      search_depth: searchDepth,
      include_answer: false,
      include_raw_content: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`Tavily returned ${res.status}: ${await res.text()}`);
  }

  const data = (await res.json()) as TavilyResponse;
  return (data.results || []).map(r => ({
    title: r.title,
    url: r.url,
    snippet: r.content,
    publishedDate: r.published_date,
    score: r.score,
    source: 'tavily' as const,
  }));
}

async function searchBrave(query: string, maxResults: number): Promise<SearchResult[]> {
  const apiKey = process.env.BRAVE_API_KEY;
  if (!apiKey) throw new Error('BRAVE_API_KEY not set');

  const params = new URLSearchParams({
    q: query,
    count: String(Math.min(Math.max(maxResults, 1), 10)),
  });

  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
    headers: {
      'X-Subscription-Token': apiKey,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`Brave returned ${res.status}: ${await res.text()}`);
  }

  const data = (await res.json()) as BraveResponse;
  return (data.web?.results || []).map(r => ({
    title: r.title,
    url: r.url,
    snippet: r.description,
    publishedDate: r.page_age,
    source: 'brave' as const,
  }));
}

function mockSearch(query: string): SearchResult[] {
  return [
    {
      title: `${query} — Mock Source 1`,
      url: 'https://example.com/1',
      snippet: 'Mock result. Set TAVILY_API_KEY or BRAVE_API_KEY in server/.env to use real search.',
      source: 'mock',
    },
    {
      title: `${query} — Mock Source 2`,
      url: 'https://example.com/2',
      snippet: 'Second mock result.',
      source: 'mock',
    },
  ];
}

/**
 * Tavily first (best for research), Brave second (broader coverage), mock last.
 */
async function webSearch(
  query: string,
  maxResults: number = 5,
  searchDepth: 'basic' | 'advanced' = 'advanced'
): Promise<SearchResult[]> {
  if (process.env.TAVILY_API_KEY) {
    try {
      const results = await searchTavily(query, maxResults, searchDepth);
      if (results.length > 0) return results;
      console.warn('[Research] Tavily returned 0 results, trying Brave');
    } catch (err) {
      console.warn('[Research] Tavily failed, trying Brave:', (err as Error).message);
    }
  }

  if (process.env.BRAVE_API_KEY) {
    try {
      const results = await searchBrave(query, maxResults);
      if (results.length > 0) return results;
      console.warn('[Research] Brave returned 0 results, falling back to mock');
    } catch (err) {
      console.warn('[Research] Brave failed, falling back to mock:', (err as Error).message);
    }
  }

  console.log('[Research] No search API configured, using mock results');
  return mockSearch(query);
}

// Exposed for testing and direct use
export { webSearch, searchTavily, searchBrave };

// ─── Research endpoint ──────────────────────────────────────

interface ResearchRequest {
  question: string;
  userId?: string;
  speakable?: boolean;
  maxTurns?: number;
}

router.post('/', async (req, res) => {
  const {
    question,
    userId = 'demo-user',
    speakable = true,
    maxTurns = 5,
  } = req.body as ResearchRequest;

  if (!question || typeof question !== 'string') {
    return res.status(400).json({ error: 'Missing research question' });
  }

  try {
    const messages: Anthropic.MessageParam[] = [
      {
        role: 'user',
        content: `${question}\n\n${
          speakable
            ? '(Format for spoken delivery via AirPods — short sentences, natural rhythm.)'
            : '(Format for written display.)'
        }`,
      },
    ];

    let finalResponse = '';
    const allSources = new Map<string, SearchResult>();
    const searchesPerformed: string[] = [];

    for (let turn = 0; turn < Math.min(Math.max(maxTurns, 1), 8); turn++) {
      const msg = await getClient().messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 4096,
        system: RESEARCH_SYSTEM_PROMPT,
        tools: RESEARCH_TOOLS,
        messages,
      });

      const toolUses = msg.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use'
      );
      const textBlocks = msg.content.filter(
        (b): b is Anthropic.TextBlock => b.type === 'text'
      );

      if (toolUses.length === 0) {
        finalResponse = textBlocks.map(b => b.text).join('\n');
        break;
      }

      messages.push({ role: 'assistant', content: msg.content });

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const toolUse of toolUses) {
        let result: string;

        if (toolUse.name === 'web_search') {
          const input = toolUse.input as {
            query: string;
            max_results?: number;
            search_depth?: 'basic' | 'advanced';
          };
          searchesPerformed.push(input.query);

          try {
            const results = await webSearch(
              input.query,
              input.max_results ?? 5,
              input.search_depth ?? 'advanced'
            );
            results.forEach(r => allSources.set(r.url, r));

            result = results
              .map((r, i) => {
                const date = r.publishedDate ? ` (${r.publishedDate})` : '';
                return `[${i + 1}] ${r.title}${date}\n${r.url}\n${r.snippet}`;
              })
              .join('\n\n');

            if (!result) result = 'No results returned.';
          } catch (err) {
            result = `Search error: ${(err as Error).message}`;
          }
        } else if (toolUse.name === 'read_memory') {
          const input = toolUse.input as { query: string };
          const memories = await memory.recall(userId, input.query, 5);
          result =
            memories.length > 0
              ? memories.map(m => `- ${m.content}`).join('\n')
              : 'No relevant memories found.';
        } else {
          result = `Unknown tool: ${toolUse.name}`;
        }

        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolUse.id,
          content: result,
        });
      }

      messages.push({ role: 'user', content: toolResults });
    }

    // Store the research outcome
    if (finalResponse) {
      await memory.store(userId, {
        content: `Researched: "${question}". Findings: ${finalResponse.substring(0, 400)}`,
        type: 'fact',
        importance: 0.7,
        metadata: {
          searchesPerformed,
          sourceCount: allSources.size,
        },
      });
    }

    res.json({
      question,
      response: finalResponse,
      sources: Array.from(allSources.values()),
      searchesPerformed,
      searchProvider: Array.from(allSources.values())[0]?.source ?? 'none',
    });
  } catch (err: any) {
    console.error('[Research] Error:', err?.message || err);
    res.status(500).json({ error: 'Research failed', message: err?.message });
  }
});

export default router;
