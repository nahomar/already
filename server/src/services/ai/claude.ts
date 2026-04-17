import Anthropic from '@anthropic-ai/sdk';
import { config } from '../../config';
import { SYSTEM_PROMPT, buildPrompt } from './prompts';

let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: config.anthropicApiKey });
  }
  return _client;
}

export interface GeneratedAction {
  actionType: string;
  title: string;
  subtitle?: string;
  description?: string;
  urgency: number;      // 0-10
  confidence: number;   // 0-10
  suggestedZone: 'green' | 'yellow' | 'red';
  icon: string;
}

const TOOLS: Anthropic.Tool[] = [
  {
    name: 'generate_actions',
    description: 'Generate proactive actions based on the analyzed signal. Each action should be specific and actionable.',
    input_schema: {
      type: 'object' as const,
      properties: {
        actions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              actionType: { type: 'string', description: 'Type of action: set_alarm, draft_email, optimize_route, summarize_doc, set_reminder, adjust_schedule, reorder_item, activate_mode, break_into_steps, set_timer, health_alert, etc.' },
              title: { type: 'string', description: 'Concise action title shown to user, e.g. "Alarm set 5:45 AM"' },
              subtitle: { type: 'string', description: 'Brief context, e.g. "Based on 7 AM meeting with Sarah Chen"' },
              description: { type: 'string', description: 'Detailed description if needed' },
              urgency: { type: 'number', description: 'Urgency score 0-10' },
              confidence: { type: 'number', description: 'Confidence score 0-10' },
              suggestedZone: { type: 'string', enum: ['green', 'yellow', 'red'], description: 'Trust zone recommendation' },
              icon: { type: 'string', description: 'Emoji icon for this action' },
            },
            required: ['actionType', 'title', 'urgency', 'confidence', 'suggestedZone', 'icon'],
          },
        },
      },
      required: ['actions'],
    },
  },
];

export interface StreamCallbacks {
  onThinkingStep: (text: string) => void;
  onActions: (actions: GeneratedAction[]) => void;
  onError: (error: Error) => void;
}

export async function processSignalWithClaude(
  signalType: string,
  signalData: any,
  userContext: any,
  callbacks: StreamCallbacks
): Promise<void> {
  try {
    const userPrompt = buildPrompt(signalType, signalData, userContext);

    const stream = await getClient().messages.stream({
      model: 'claude-3-haiku-20240307',
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      tools: TOOLS,
      messages: [{ role: 'user', content: userPrompt }],
    });

    let currentText = '';

    for await (const event of stream) {
      if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          currentText += event.delta.text;
          // Extract thinking steps (lines that start with a number or bullet)
          const lines = currentText.split('\n');
          const lastLine = lines[lines.length - 1];
          if (lastLine && (lastLine.match(/^\d+\./) || lastLine.startsWith('- ') || lastLine.startsWith('→'))) {
            callbacks.onThinkingStep(lastLine.trim());
          }
        }
      }
    }

    // Get the final message
    const finalMessage = await stream.finalMessage();

    // Extract tool use results
    for (const block of finalMessage.content) {
      if (block.type === 'tool_use' && block.name === 'generate_actions') {
        const input = block.input as { actions: GeneratedAction[] };
        callbacks.onActions(input.actions);
        return;
      }
    }

    // If no tool use, try to extract actions from text
    callbacks.onActions([]);
  } catch (error) {
    callbacks.onError(error instanceof Error ? error : new Error(String(error)));
  }
}
