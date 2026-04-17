/**
 * Voice endpoint — handles transcript → Claude → text response.
 *
 * Client flow:
 *   1. App: wake word fires → start STT
 *   2. App: user speaks, STT produces transcript
 *   3. App: POST /api/voice { input, history }
 *   4. Server: Claude generates response using personality prompt + memory
 *   5. App: TTS speaks response
 */

import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config';
import { PERSONALITY_SYSTEM_PROMPT, buildConversationPrompt, ConversationTurn } from '../services/ai/personality';
import { memory } from '../services/ai/memory';

const router = Router();

let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: config.anthropicApiKey });
  }
  return _client;
}

interface VoiceRequest {
  input: string;
  history?: ConversationTurn[];
  userId?: string;
}

router.post('/', async (req, res) => {
  const { input, history = [], userId = 'demo-user' } = req.body as VoiceRequest;

  if (!input || typeof input !== 'string') {
    return res.status(400).json({ error: 'Missing input text' });
  }

  try {
    // Retrieve relevant memories
    const relevantMemories = await memory.recall(userId, input, 5);
    const memoryContext = relevantMemories.length > 0
      ? `Relevant memories:\n${relevantMemories.map(m => `- ${m.content}`).join('\n')}`
      : '';

    const userContext = {
      currentTime: new Date().toISOString(),
      timezone: 'America/Los_Angeles',
      memory: memoryContext,
    };

    const userPrompt = buildConversationPrompt(input, history, userContext);

    const message = await getClient().messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 1024,
      system: PERSONALITY_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    });

    // Extract text response
    const responseText = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map(block => block.text)
      .join('');

    // Store this interaction in memory
    await memory.store(userId, {
      content: `User asked: "${input}". ALREADY responded: "${responseText.substring(0, 200)}"`,
      type: 'conversation',
      importance: 0.5,
    });

    res.json({
      response: responseText,
      usage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
      },
    });
  } catch (err: any) {
    console.error('[Voice] Error:', err.message);
    res.status(500).json({
      error: 'Voice processing failed',
      message: err.message,
    });
  }
});

export default router;
