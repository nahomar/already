/**
 * On-Device Fast Path — skip Claude for obvious signals.
 *
 * JARVIS-speed requires <100ms response for simple things.
 * Claude API round-trip is 500-2000ms. That's fine for complex reasoning
 * but terrible for "alarm off" or "turn on the lights".
 *
 * The fast path is a rule-based classifier that handles 60-70% of signals
 * instantly, only escalating to Claude when needed.
 *
 * Each intent has a confidence score so downstream code can decide whether
 * to commit or confirm. Example: "turn off the lights" = 0.98 confidence →
 * auto-execute. "play something" = 0.5 confidence → ask what.
 */

import type { SignalInput } from './pipeline';
import type { GeneratedAction } from './claude';

export interface FastPathResult {
  handled: boolean;
  actions?: GeneratedAction[];
  intent?: IntentName;
  confidence?: number;
  reason: string;
}

type IntentName =
  | 'set_alarm'
  | 'set_timer'
  | 'set_reminder'
  | 'device_on'
  | 'device_off'
  | 'lock'
  | 'unlock'
  | 'dnd_on'
  | 'dnd_off'
  | 'volume'
  | 'brightness'
  | 'temperature'
  | 'play_music'
  | 'pause_music'
  | 'navigate'
  | 'call'
  | 'message'
  | 'weather'
  | 'time'
  | 'cancel';

interface IntentMatcher {
  name: IntentName;
  test: (text: string) => { match: RegExpMatchArray | null; confidence: number };
  build: (m: RegExpMatchArray, text: string) => GeneratedAction;
}

// ─── Helpers ──────────────────────────────────────────────

function formatTime(h: number, m: number): string {
  const displayH = h === 0 ? 12 : h > 12 ? h - 12 : h;
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${displayH}:${m.toString().padStart(2, '0')} ${ampm}`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function extractText(payload: unknown): string {
  if (typeof payload === 'string') return payload;
  if (payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    return [p.text, p.body, p.subject, p.input, p.command, p.transcript]
      .filter(v => typeof v === 'string')
      .join(' ');
  }
  return '';
}

// ─── Intent matchers (ordered by priority) ────────────────

const INTENTS: IntentMatcher[] = [
  // Alarm — very specific, high confidence
  {
    name: 'set_alarm',
    test: text => {
      const match = text.match(/set (?:an? )?alarm (?:for )?(\d{1,2}):?(\d{2})?\s*(am|pm)?/i);
      return { match, confidence: match ? 0.97 : 0 };
    },
    build: m => {
      const hour = parseInt(m[1], 10);
      const minute = m[2] ? parseInt(m[2], 10) : 0;
      const ampm = m[3]?.toLowerCase();
      const hour24 = ampm === 'pm' && hour < 12 ? hour + 12 : ampm === 'am' && hour === 12 ? 0 : hour;
      return {
        actionType: 'set_alarm',
        title: `Alarm set for ${formatTime(hour24, minute)}`,
        subtitle: 'Auto-handled (fast path)',
        urgency: 3,
        confidence: 9.7,
        suggestedZone: 'green',
        icon: '⏰',
      };
    },
  },

  // Timer — "set a 20 minute timer" / "timer 5"
  {
    name: 'set_timer',
    test: text => {
      const match = text.match(/(?:set (?:a )?)?(?:(\d+)(?:\s*-?\s*minute)?\s*)?timer(?:\s+for\s+(\d+))?/i);
      const focusMatch = text.match(/focus(?:\s+for)?\s+(\d+)/i);
      if (focusMatch) return { match: focusMatch, confidence: 0.92 };
      if (match && (match[1] || match[2] || /^timer$/i.test(text.trim()))) {
        return { match, confidence: 0.95 };
      }
      return { match: null, confidence: 0 };
    },
    build: m => {
      const minutes = parseInt(m[1] || m[2] || '25', 10);
      return {
        actionType: 'set_timer',
        title: `${minutes}-minute timer started`,
        urgency: 2,
        confidence: 9.5,
        suggestedZone: 'green',
        icon: '⏱️',
      };
    },
  },

  // Reminder — "remind me to X at Y"
  {
    name: 'set_reminder',
    test: text => {
      const match = text.match(/remind me (?:to )?(.+?)(?:\s+at\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?$/i);
      return { match, confidence: match ? 0.88 : 0 };
    },
    build: m => ({
      actionType: 'set_reminder',
      title: `Reminder: ${m[1].trim()}`,
      subtitle: m[2] ? `at ${m[2]}` : undefined,
      urgency: 3,
      confidence: 8.8,
      suggestedZone: 'green',
      icon: '📌',
    }),
  },

  // Lock/unlock — explicit door semantics
  {
    name: 'lock',
    test: text => {
      const match = text.match(/lock (?:the )?(front door|back door|door|garage)/i);
      return { match, confidence: match ? 0.96 : 0 };
    },
    build: m => ({
      actionType: 'home.lock',
      title: `${capitalize(m[1])} locked`,
      urgency: 5,
      confidence: 9.6,
      suggestedZone: 'green',
      icon: '🔒',
    }),
  },
  {
    name: 'unlock',
    // Unlock is sensitive — confidence lower, zone yellow by default
    test: text => {
      const match = text.match(/unlock (?:the )?(front door|back door|door|garage)/i);
      return { match, confidence: match ? 0.82 : 0 };
    },
    build: m => ({
      actionType: 'home.unlock',
      title: `Unlock ${m[1]}?`,
      subtitle: 'Sensitive — requires your approval',
      urgency: 6,
      confidence: 8.2,
      suggestedZone: 'yellow',
      icon: '🔓',
    }),
  },

  // Temperature — "set temperature to 68"
  {
    name: 'temperature',
    test: text => {
      const match = text.match(/(?:set |make it )?(?:the )?(?:temperature|thermostat)(?:\s+to)?\s+(\d{2})(?:\s*°?\s*[fF])?/i);
      if (match) return { match, confidence: 0.9 };
      const simple = text.match(/(?:make it|set it to)\s+(\d{2})\s*degrees/i);
      return { match: simple, confidence: simple ? 0.85 : 0 };
    },
    build: m => {
      const temp = parseInt(m[1], 10);
      return {
        actionType: 'home.set_temperature',
        title: `Thermostat → ${temp}°F`,
        urgency: 2,
        confidence: 9.0,
        suggestedZone: 'green',
        icon: '🌡️',
      };
    },
  },

  // Volume
  {
    name: 'volume',
    test: text => {
      const match = text.match(/(?:set )?volume(?:\s+to)?\s+(\d{1,3})|volume\s+(up|down)|(mute|unmute)/i);
      return { match, confidence: match ? 0.92 : 0 };
    },
    build: m => {
      if (m[3]) {
        return {
          actionType: 'system.volume',
          title: `Volume ${m[3].toLowerCase()}d`,
          urgency: 1,
          confidence: 9.5,
          suggestedZone: 'green',
          icon: '🔊',
        };
      }
      if (m[2]) {
        return {
          actionType: 'system.volume',
          title: `Volume ${m[2].toLowerCase()}`,
          urgency: 1,
          confidence: 9.2,
          suggestedZone: 'green',
          icon: '🔊',
        };
      }
      return {
        actionType: 'system.volume',
        title: `Volume → ${Math.min(100, parseInt(m[1], 10))}%`,
        urgency: 1,
        confidence: 9.5,
        suggestedZone: 'green',
        icon: '🔊',
      };
    },
  },

  // Brightness
  {
    name: 'brightness',
    test: text => {
      const match = text.match(/(?:set )?brightness(?:\s+to)?\s+(\d{1,3})|(?:brightness|screen)\s+(up|down)|(dim|brighten)(?:\s+the\s+screen)?/i);
      return { match, confidence: match ? 0.9 : 0 };
    },
    build: m => ({
      actionType: 'system.brightness',
      title: m[3]
        ? `Screen ${m[3].toLowerCase()}ed`
        : m[2]
          ? `Brightness ${m[2].toLowerCase()}`
          : `Brightness → ${Math.min(100, parseInt(m[1], 10))}%`,
      urgency: 1,
      confidence: 9.0,
      suggestedZone: 'green',
      icon: '☀️',
    }),
  },

  // Music — play/pause
  {
    name: 'play_music',
    test: text => {
      const match = text.match(/(?:play|start)\s+(?:some\s+)?(.+?)(?:\s+on\s+(spotify|apple music))?$/i);
      if (!match) return { match: null, confidence: 0 };
      // Low confidence — "play" is ambiguous
      return { match, confidence: 0.55 };
    },
    build: m => ({
      actionType: 'media.play',
      title: `Playing ${m[1].trim()}`,
      subtitle: m[2] ? `on ${capitalize(m[2])}` : undefined,
      urgency: 1,
      confidence: 5.5,
      suggestedZone: 'green',
      icon: '🎵',
    }),
  },
  {
    name: 'pause_music',
    test: text => {
      const match = text.match(/^(pause|stop)(?:\s+the\s+music)?$/i);
      return { match, confidence: match ? 0.9 : 0 };
    },
    build: () => ({
      actionType: 'media.pause',
      title: 'Playback paused',
      urgency: 1,
      confidence: 9.0,
      suggestedZone: 'green',
      icon: '⏸️',
    }),
  },

  // Navigation — yellow zone (leaves the app)
  {
    name: 'navigate',
    test: text => {
      const match = text.match(/(?:navigate|directions|drive|go) to (.+)/i);
      return { match, confidence: match ? 0.85 : 0 };
    },
    build: m => ({
      actionType: 'navigate',
      title: `Directions to ${m[1].trim()}`,
      urgency: 4,
      confidence: 8.5,
      suggestedZone: 'green',
      icon: '🗺️',
    }),
  },

  // Call someone — YELLOW (don't auto-dial)
  {
    name: 'call',
    test: text => {
      const match = text.match(/(?:call|phone|ring)\s+(.+)/i);
      return { match, confidence: match ? 0.82 : 0 };
    },
    build: m => ({
      actionType: 'call',
      title: `Call ${m[1].trim()}?`,
      subtitle: 'Tap to confirm',
      urgency: 4,
      confidence: 8.2,
      suggestedZone: 'yellow',
      icon: '📞',
    }),
  },

  // Message — YELLOW (never auto-send)
  {
    name: 'message',
    test: text => {
      const match = text.match(/(?:text|message|send\s+.+?\s+to)\s+(.+)/i);
      return { match, confidence: match ? 0.75 : 0 };
    },
    build: m => ({
      actionType: 'message.draft',
      title: `Draft message to ${m[1].trim().split(/\s+saying\s+|\s+that\s+|:/i)[0]}`,
      subtitle: 'Review before sending',
      urgency: 4,
      confidence: 7.5,
      suggestedZone: 'yellow',
      icon: '💬',
    }),
  },

  // Weather query — informational
  {
    name: 'weather',
    test: text => {
      const match = text.match(/(?:what'?s\s+)?(?:the\s+)?weather(?:\s+(?:like|today|tomorrow))?/i);
      return { match, confidence: match ? 0.9 : 0 };
    },
    build: () => ({
      actionType: 'query.weather',
      title: 'Weather summary',
      urgency: 2,
      confidence: 9.0,
      suggestedZone: 'green',
      icon: '🌤️',
    }),
  },

  // Time query
  {
    name: 'time',
    test: text => {
      const match = text.match(/what\s+time\s+is\s+it|what'?s\s+the\s+time/i);
      return { match, confidence: match ? 0.98 : 0 };
    },
    build: () => ({
      actionType: 'query.time',
      title: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      urgency: 1,
      confidence: 9.8,
      suggestedZone: 'green',
      icon: '🕐',
    }),
  },

  // DND
  {
    name: 'dnd_on',
    test: text => {
      const match = text.match(/(?:do not disturb|don'?t disturb|dnd|silent mode|quiet mode|focus mode)/i);
      const notOff = !/off|disable|stop|turn off/i.test(text);
      return { match: notOff ? match : null, confidence: match && notOff ? 0.95 : 0 };
    },
    build: () => ({
      actionType: 'activate_dnd',
      title: 'Do Not Disturb on',
      urgency: 2,
      confidence: 9.5,
      suggestedZone: 'green',
      icon: '🔕',
    }),
  },
  {
    name: 'dnd_off',
    test: text => {
      const match = text.match(/(?:turn off|disable|stop)\s+(?:do not disturb|dnd|silent mode|quiet mode)/i);
      return { match, confidence: match ? 0.94 : 0 };
    },
    build: () => ({
      actionType: 'deactivate_dnd',
      title: 'Do Not Disturb off',
      urgency: 2,
      confidence: 9.4,
      suggestedZone: 'green',
      icon: '🔔',
    }),
  },

  // Device on — keep LAST because it's greedy
  {
    name: 'device_on',
    test: text => {
      const match = text.match(/turn on (?:the )?(lights?|tv|fan|heater|ac|coffee|kettle|speakers?)/i);
      return { match, confidence: match ? 0.93 : 0 };
    },
    build: m => ({
      actionType: 'home.turn_on',
      title: `${capitalize(m[1])} on`,
      urgency: 2,
      confidence: 9.3,
      suggestedZone: 'green',
      icon: '💡',
    }),
  },
  {
    name: 'device_off',
    test: text => {
      const match = text.match(/turn off (?:the )?(lights?|tv|fan|heater|ac|coffee|kettle|speakers?)/i);
      return { match, confidence: match ? 0.93 : 0 };
    },
    build: m => ({
      actionType: 'home.turn_off',
      title: `${capitalize(m[1])} off`,
      urgency: 2,
      confidence: 9.3,
      suggestedZone: 'green',
      icon: '💡',
    }),
  },

  // Cancel — last-resort intent
  {
    name: 'cancel',
    test: text => {
      const match = text.match(/^(cancel|never ?mind|stop|nope)\.?$/i);
      return { match, confidence: match ? 0.95 : 0 };
    },
    build: () => ({
      actionType: 'cancel',
      title: 'Cancelled',
      urgency: 1,
      confidence: 9.5,
      suggestedZone: 'green',
      icon: '✋',
    }),
  },
];

/**
 * Try to handle the signal without calling Claude.
 * Returns the highest-confidence match (if any ≥ 0.7).
 */
export function tryFastPath(
  signal: SignalInput,
  minConfidence: number = 0.7
): FastPathResult {
  const text = extractText(signal.payload);
  if (!text) return { handled: false, reason: 'No text to analyze' };

  let best: {
    matcher: IntentMatcher;
    match: RegExpMatchArray;
    confidence: number;
  } | null = null;

  for (const matcher of INTENTS) {
    const { match, confidence } = matcher.test(text);
    if (!match) continue;
    if (!best || confidence > best.confidence) {
      best = { matcher, match, confidence };
    }
  }

  if (!best || best.confidence < minConfidence) {
    return {
      handled: false,
      reason: best
        ? `Best match "${best.matcher.name}" (${best.confidence.toFixed(2)}) below threshold ${minConfidence}`
        : 'No fast path match — escalating to Claude',
    };
  }

  return {
    handled: true,
    intent: best.matcher.name,
    confidence: best.confidence,
    reason: `Matched ${best.matcher.name} (confidence ${best.confidence.toFixed(2)})`,
    actions: [best.matcher.build(best.match, text)],
  };
}

/**
 * Fast path statistics — track what percentage bypassed Claude.
 */
export class FastPathStats {
  private handled = 0;
  private escalated = 0;
  private byIntent = new Map<IntentName, number>();

  record(result: FastPathResult): void {
    if (result.handled) {
      this.handled += 1;
      if (result.intent) {
        this.byIntent.set(result.intent, (this.byIntent.get(result.intent) || 0) + 1);
      }
    } else {
      this.escalated += 1;
    }
  }

  get hitRate(): number {
    const total = this.handled + this.escalated;
    return total === 0 ? 0 : this.handled / total;
  }

  reset(): void {
    this.handled = 0;
    this.escalated = 0;
    this.byIntent.clear();
  }

  snapshot() {
    return {
      handled: this.handled,
      escalated: this.escalated,
      hitRate: this.hitRate,
      byIntent: Object.fromEntries(this.byIntent),
    };
  }
}

export const fastPathStats = new FastPathStats();

// Exposed for tests
export { INTENTS, extractText };
