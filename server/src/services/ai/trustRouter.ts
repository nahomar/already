import type { GeneratedAction } from './claude';

export interface TrustConfig {
  categoryTrust: number;  // 0-1, from user_category_trust table
  userOverride?: 'green' | 'yellow' | 'red';  // explicit user preference
}

// Categories that should never be green-zoned regardless of trust
const ALWAYS_YELLOW_OR_RED = new Set([
  'finance', 'legal', 'sensitive_comms',
]);

// Action types that are always safe to auto-execute
const ALWAYS_GREEN_ACTIONS = new Set([
  'set_alarm', 'optimize_route', 'activate_dnd', 'set_reminder',
  'activate_night_mode', 'charge_reminder', 'hold_notifications',
  'start_focus_playlist', 'set_timer',
]);

export function routeToZone(
  action: GeneratedAction,
  categoryId: string,
  trustConfig: TrustConfig
): 'green' | 'yellow' | 'red' {
  // User explicit override always wins
  if (trustConfig.userOverride) {
    return trustConfig.userOverride;
  }

  // Red zone: sensitive categories with low trust
  if (ALWAYS_YELLOW_OR_RED.has(categoryId) && action.suggestedZone === 'green') {
    return 'yellow';
  }

  // If action type is inherently safe AND trust is decent, auto-green
  if (ALWAYS_GREEN_ACTIONS.has(action.actionType) && trustConfig.categoryTrust >= 0.5) {
    return 'green';
  }

  // High trust → respect Claude's suggestion
  if (trustConfig.categoryTrust > 0.8) {
    return action.suggestedZone;
  }

  // Medium trust → yellow at most
  if (trustConfig.categoryTrust > 0.4) {
    return action.suggestedZone === 'green' ? 'yellow' : action.suggestedZone;
  }

  // Low trust → always yellow or red
  return action.suggestedZone === 'red' ? 'red' : 'yellow';
}

export function computeFinalScore(action: GeneratedAction): number {
  // Weighted composite: urgency * 0.3 + confidence * 0.3 + impact * 0.2 + preference * 0.2
  // For now, use urgency and confidence since we don't have impact/preference yet
  return Math.round((action.urgency * 0.5 + action.confidence * 0.5) * 100) / 100;
}
