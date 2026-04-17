// ── Zone Types ──
export type Zone = 'auto' | 'review' | 'info';

export interface ZoneStyle {
  color: string;
  bg: string;
  border: string;
  label: string;
}

// ── Signal Types ──
export interface ActionResult {
  icon: string;
  t: string;
  z: Zone;
}

export interface Signal {
  id: number;
  delay: number;
  icon: string;
  src: string;
  sig: string;
  badge?: string;
  badgeColor?: string;
  thinking: string[];
  results: ActionResult[];
}

// ── Stats ──
export interface Stats {
  auto: number;
  review: number;
  insights: number;
  saved: number;
}

// ── WebSocket Protocol ──
export type WSMessage =
  | { type: 'signal.new'; signal: Signal }
  | { type: 'thinking.step'; signalId: string; text: string }
  | { type: 'action.created'; action: Action }
  | { type: 'action.executed'; actionId: string; result: string }
  | { type: 'stats.updated'; stats: Stats };

// ── Action (DB model) ──
export interface Action {
  id: string;
  categoryId: string;
  actionType: string;
  title: string;
  subtitle?: string;
  zone: 'green' | 'yellow' | 'red';
  status: 'pending' | 'auto_completed' | 'awaiting_review' | 'approved' | 'executed' | 'dismissed' | 'expired' | 'failed';
  urgencyScore: number;
  confidenceScore: number;
  createdAt: string;
}
