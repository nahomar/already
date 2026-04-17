/**
 * Vision endpoint — send an image, get structured insights.
 *
 * Use cases:
 *   - Scan receipt → extract merchant, amount, category, date → create signal
 *   - Photograph document → OCR + summarize → add to vault
 *   - Point camera at handwritten note → transcribe
 *   - Identify object for purchase tracking
 *   - Read a sign/menu in another language
 *
 * The client sends base64 image data. Claude Vision does the heavy lifting.
 */

import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config';
import { memory } from '../services/ai/memory';

const router = Router();

let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: config.anthropicApiKey });
  }
  return _client;
}

type VisionTask =
  | 'receipt'      // extract merchant, amount, date, category
  | 'document'     // OCR + summary + classify
  | 'handwriting'  // transcribe
  | 'identify'     // what is this object
  | 'translate'    // text in image → English
  | 'open';        // general description

const TASK_PROMPTS: Record<VisionTask, string> = {
  receipt: `Analyze this receipt. Return JSON with: merchant, total_amount, currency, date, category (food/gas/retail/etc), line_items (array of {name, price}).`,

  document: `Read and summarize this document. Return JSON with: document_type (invoice/contract/insurance_card/etc), key_fields (extracted), summary (2-3 sentences), action_items (array of strings).`,

  handwriting: `Transcribe the handwritten text in this image exactly as written. Return plain text only.`,

  identify: `Identify what's in this image. Return JSON with: primary_object, brand (if visible), likely_category, confidence (0-1), notes.`,

  translate: `Extract all text from this image and translate to English. Return JSON with: original_language, original_text, english_translation.`,

  open: `Describe what you see in this image. Be concise and specific.`,
};

interface VisionRequest {
  image: string;         // base64 data URL: "data:image/jpeg;base64,..."
  task?: VisionTask;
  userId?: string;
  context?: string;      // optional extra context from user
}

router.post('/', async (req, res) => {
  const { image, task = 'open', userId = 'demo-user', context } = req.body as VisionRequest;

  if (!image || typeof image !== 'string') {
    return res.status(400).json({ error: 'Missing image (base64 data URL)' });
  }

  // Parse data URL
  const match = image.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Invalid image format. Expected data URL.' });
  }
  const [, mediaType, base64Data] = match;

  const prompt = TASK_PROMPTS[task] + (context ? `\n\nUser context: ${context}` : '');

  try {
    const message = await getClient().messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: mediaType as 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp',
                data: base64Data,
              },
            },
            { type: 'text', text: prompt },
          ],
        },
      ],
    });

    const responseText = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map(block => block.text)
      .join('');

    // Try to parse as JSON if the task expects structured output
    let structured: unknown = null;
    if (task !== 'open' && task !== 'handwriting') {
      try {
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          structured = JSON.parse(jsonMatch[0]);
        }
      } catch {
        // not JSON, return as text
      }
    }

    // Store what we saw in memory
    await memory.store(userId, {
      content: `Image analyzed (${task}): ${responseText.substring(0, 300)}`,
      type: 'entity',
      importance: 0.4,
      metadata: { task, hasStructuredData: !!structured },
    });

    res.json({
      task,
      text: responseText,
      structured,
      usage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
      },
    });
  } catch (err: any) {
    console.error('[Vision] Error:', err.message);
    res.status(500).json({
      error: 'Vision processing failed',
      message: err.message,
    });
  }
});

export default router;
