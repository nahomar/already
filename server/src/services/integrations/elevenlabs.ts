/**
 * ElevenLabs Streaming TTS — Jarvis voice with interruption support.
 *
 * expo-speech is fine for MVP but sounds robotic and doesn't stream.
 * ElevenLabs streams audio as Claude produces text, so the user hears
 * the first word in ~200ms instead of waiting for the full response.
 *
 * Supports Voice Activity Detection (VAD) on the client — if the user
 * starts talking while ALREADY is speaking, we cancel the TTS stream
 * immediately, just like interrupting Jarvis mid-sentence.
 *
 * Falls back gracefully to /api/voice (non-streaming) when no key is set.
 */

import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../../config';
import { PERSONALITY_SYSTEM_PROMPT, buildConversationPrompt, ConversationTurn } from '../ai/personality';
import { memory } from '../ai/memory';

const router = Router();

let _claude: Anthropic | null = null;
function getClaude(): Anthropic {
  if (!_claude) _claude = new Anthropic({ apiKey: config.anthropicApiKey });
  return _claude;
}

const ELEVEN_BASE = 'https://api.elevenlabs.io/v1';
// Default to "Adam" voice — deep, calm, Jarvis-esque
const DEFAULT_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB';

interface VoiceStreamRequest {
  input: string;
  history?: ConversationTurn[];
  userId?: string;
  voiceId?: string;
}

/**
 * Stream Claude's response as text-plus-audio chunks.
 * Client receives a multipart response: text lines for the transcript,
 * audio bytes for playback. We use SSE-style framing.
 */
router.post('/', async (req, res) => {
  const { input, history = [], userId = 'demo-user', voiceId = DEFAULT_VOICE_ID } =
    req.body as VoiceStreamRequest;

  if (!input) {
    return res.status(400).json({ error: 'Missing input' });
  }

  const elevenKey = process.env.ELEVENLABS_API_KEY;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  let cancelled = false;
  req.on('close', () => {
    cancelled = true;
  });

  try {
    // Step 1: Gather memory context
    const relevantMemories = await memory.recall(userId, input, 5);
    const memoryContext = relevantMemories.length > 0
      ? `Relevant memories:\n${relevantMemories.map(m => `- ${m.content}`).join('\n')}`
      : '';

    const userPrompt = buildConversationPrompt(input, history, {
      currentTime: new Date().toISOString(),
      timezone: 'America/Los_Angeles',
      memory: memoryContext,
    });

    // Step 2: Stream Claude
    let fullText = '';
    let sentenceBuffer = '';

    const stream = await getClaude().messages.stream({
      model: 'claude-sonnet-4-5',
      max_tokens: 1024,
      system: PERSONALITY_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
    });

    for await (const event of stream) {
      if (cancelled) break;
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        const chunk = event.delta.text;
        fullText += chunk;
        sentenceBuffer += chunk;

        send('text', { chunk });

        // Flush complete sentences to TTS for streaming audio
        const sentenceEnd = sentenceBuffer.search(/[.!?]\s/);
        if (sentenceEnd !== -1) {
          const sentence = sentenceBuffer.substring(0, sentenceEnd + 1);
          sentenceBuffer = sentenceBuffer.substring(sentenceEnd + 1);

          if (elevenKey && sentence.trim()) {
            await streamSentenceAudio(sentence, voiceId, elevenKey, send);
          }
        }
      }
    }

    // Flush remaining buffer
    if (!cancelled && sentenceBuffer.trim()) {
      if (elevenKey) {
        await streamSentenceAudio(sentenceBuffer, voiceId, elevenKey, send);
      }
    }

    // Store interaction
    await memory.store(userId, {
      content: `User: "${input}". ALREADY: "${fullText.substring(0, 200)}"`,
      type: 'conversation',
      importance: 0.5,
    });

    send('done', { fullText });
  } catch (err: any) {
    console.error('[Voice:stream] Error:', err?.message || err);
    send('error', { message: err?.message || 'Unknown error' });
  } finally {
    res.end();
  }
});

async function streamSentenceAudio(
  text: string,
  voiceId: string,
  apiKey: string,
  send: (event: string, data: unknown) => void
): Promise<void> {
  try {
    const res = await fetch(`${ELEVEN_BASE}/text-to-speech/${voiceId}/stream`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_turbo_v2_5',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0.0,
          use_speaker_boost: true,
        },
        output_format: 'mp3_44100_128',
      }),
    });

    if (!res.ok) {
      console.warn('[ElevenLabs] HTTP', res.status);
      return;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    const base64 = buffer.toString('base64');
    send('audio', { mime: 'audio/mpeg', base64, text });
  } catch (err) {
    console.error('[ElevenLabs] Stream error:', err);
  }
}

export default router;
