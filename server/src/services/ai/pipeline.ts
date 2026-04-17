import { v4 as uuidv4 } from 'uuid';
import { processSignalWithClaude, GeneratedAction } from './claude';
import { routeToZone, computeFinalScore, TrustConfig } from './trustRouter';
import { getWeatherForecast, getWeatherContext } from '../integrations/weather';
import { getRouteOptions, getRouteContext } from '../integrations/maps';
import { getCalendarContext } from '../integrations/calendar';
import { oauthClients } from '../../routes/auth';
import { EventEmitter } from 'events';

export interface SignalInput {
  id: string;
  userId: string;
  sourceType: string;
  signalType: string;
  categoryId: string;
  payload: any;
  urgencyScore?: number;
}

export interface ProcessedAction {
  id: string;
  signalId: string;
  userId: string;
  categoryId: string;
  actionType: string;
  title: string;
  subtitle?: string;
  description?: string;
  icon: string;
  urgencyScore: number;
  confidenceScore: number;
  finalScore: number;
  zone: 'green' | 'yellow' | 'red';
  status: string;
  createdAt: string;
}

// Global event bus for WebSocket broadcasting
export const pipelineEvents = new EventEmitter();

async function gatherContext(signal: SignalInput): Promise<any> {
  const context: any = {
    timezone: 'America/Los_Angeles',
    currentTime: new Date().toISOString(),
  };

  // Gather enrichment data in parallel
  const enrichments = await Promise.allSettled([
    // Weather
    getWeatherForecast().then(forecast => {
      if (forecast) context.weather = getWeatherContext(forecast);
    }),

    // Calendar (if Google is connected)
    (async () => {
      const oauth = oauthClients.get(signal.userId);
      if (oauth) {
        context.calendar = await getCalendarContext(oauth);
      } else {
        context.calendar = 'Calendar not connected. Assume user has a meeting at 7 AM based on email context.';
      }
    })(),

    // Routes (for work/travel signals)
    (async () => {
      if (['work', 'travel'].includes(signal.categoryId)) {
        const routes = await getRouteOptions('Home', 'Office');
        context.routes = getRouteContext(routes);
      }
    })(),
  ]);

  return context;
}

export async function processSignal(signal: SignalInput): Promise<ProcessedAction[]> {
  const actions: ProcessedAction[] = [];

  // Gather enriched context (weather, calendar, routes)
  const userContext = await gatherContext(signal);

  // Default trust config (in production, query user_category_trust)
  const trustConfig: TrustConfig = {
    categoryTrust: 0.6,  // default medium trust
  };

  // Emit signal.new event
  pipelineEvents.emit('signal.new', {
    type: 'signal.new',
    signal: {
      id: signal.id,
      sourceType: signal.sourceType,
      signalType: signal.signalType,
      categoryId: signal.categoryId,
    },
  });

  await processSignalWithClaude(
    signal.signalType,
    signal.payload,
    userContext,
    {
      onThinkingStep: (text: string) => {
        pipelineEvents.emit('thinking.step', {
          type: 'thinking.step',
          signalId: signal.id,
          text,
          userId: signal.userId,
        });
      },

      onActions: (generatedActions: GeneratedAction[]) => {
        for (const genAction of generatedActions) {
          const zone = routeToZone(genAction, signal.categoryId, trustConfig);
          const finalScore = computeFinalScore(genAction);

          const action: ProcessedAction = {
            id: uuidv4(),
            signalId: signal.id,
            userId: signal.userId,
            categoryId: signal.categoryId,
            actionType: genAction.actionType,
            title: genAction.title,
            subtitle: genAction.subtitle,
            description: genAction.description,
            icon: genAction.icon,
            urgencyScore: genAction.urgency,
            confidenceScore: genAction.confidence,
            finalScore,
            zone,
            status: zone === 'green' ? 'auto_completed' : 'awaiting_review',
            createdAt: new Date().toISOString(),
          };

          actions.push(action);

          // Emit action created
          pipelineEvents.emit('action.created', {
            type: 'action.created',
            action,
            userId: signal.userId,
          });

          // Auto-execute green zone actions
          if (zone === 'green') {
            pipelineEvents.emit('action.executed', {
              type: 'action.executed',
              actionId: action.id,
              result: 'auto_completed',
              userId: signal.userId,
            });
          }
        }

        // Emit stats update
        const autoCount = actions.filter(a => a.zone === 'green').length;
        const reviewCount = actions.filter(a => a.zone === 'yellow').length;
        const infoCount = actions.filter(a => a.zone === 'red').length;
        pipelineEvents.emit('stats.updated', {
          type: 'stats.updated',
          stats: { auto: autoCount, review: reviewCount, insights: infoCount, saved: 0 },
          userId: signal.userId,
        });
      },

      onError: (error: Error) => {
        console.error(`Pipeline error for signal ${signal.id}:`, error.message);
      },
    }
  );

  return actions;
}
