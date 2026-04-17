/**
 * Multi-Agent Orchestrator
 *
 * JARVIS in MCU canon runs multiple reasoning threads in parallel —
 * suit diagnostics, incoming fire analysis, Tony's vitals, mission planning.
 *
 * ALREADY's orchestrator routes each signal to a specialist agent with:
 *   - Domain-specific prompt
 *   - Domain-specific tool set
 *   - Domain-specific trust defaults
 *
 * The orchestrator itself is a meta-agent that:
 *   1. Classifies the incoming signal
 *   2. Dispatches to one or more specialists
 *   3. Merges their outputs
 *   4. Handles inter-agent handoffs ("finance agent flagged this, pass to negotiation agent")
 */

import { v4 as uuidv4 } from 'uuid';

export type AgentId =
  | 'work'          // emails, meetings, deadlines
  | 'health'        // medical, fitness, sleep
  | 'finance'       // bills, spending, negotiation
  | 'social'        // partner sync, family, birthdays
  | 'home'          // IoT, groceries, maintenance
  | 'adhd'          // executive function support
  | 'caregiver'     // monitoring family members
  | 'emotional'    // stress detection, wellbeing
  | 'research'      // deep investigation / web search
  | 'default';      // catch-all

export interface AgentConfig {
  id: AgentId;
  name: string;
  description: string;
  systemPrompt: string;
  defaultTrustZone: 'green' | 'yellow' | 'red';
  categories: string[]; // maps from signal categoryId
  maxTokens: number;
  canDelegate: AgentId[]; // agents this one can hand off to
}

const AGENTS: Record<AgentId, AgentConfig> = {
  work: {
    id: 'work',
    name: 'Work Agent',
    description: 'Handles emails, meetings, deadlines, and professional correspondence.',
    systemPrompt: `You specialize in the user's professional life. Focus on:
- Meeting prep (summarize docs, pull context, check calendar)
- Email triage (categorize by urgency, draft replies for YELLOW)
- Deadline tracking (never miss a due date)
- Cross-reference with weather/traffic for commute
Never send anything as the user without explicit approval.`,
    defaultTrustZone: 'yellow',
    categories: ['work', 'career'],
    maxTokens: 2048,
    canDelegate: ['research'],
  },

  health: {
    id: 'health',
    name: 'Health Agent',
    description: 'Monitors health patterns, medications, appointments, and wellness.',
    systemPrompt: `You specialize in the user's health. Focus on:
- Pattern anomaly detection (sleep, activity, typing cadence)
- Medication tracking (refills, adherence, side effects)
- Appointment prep (pre-visit questions, lab work due dates)
- Gentle framing — health is emotionally charged, never alarmist
You are not a doctor. Always suggest "check with your doctor" for diagnostics.`,
    defaultTrustZone: 'yellow',
    categories: ['health', 'healthcare', 'fitness', 'mental'],
    maxTokens: 1536,
    canDelegate: ['caregiver', 'emotional'],
  },

  finance: {
    id: 'finance',
    name: 'Finance Agent',
    description: 'Tracks bills, spending, subscriptions, negotiates prices.',
    systemPrompt: `You specialize in the user's finances. Focus on:
- Bill price changes (flag increases, research competitive rates)
- Subscription audits (unused recurring charges)
- Spending anomalies (unusual patterns, fraud detection)
- Never auto-move money. All financial actions are YELLOW or RED.
You may DRAFT negotiation scripts but never execute calls without approval.`,
    defaultTrustZone: 'yellow',
    categories: ['finance', 'shopping'],
    maxTokens: 1536,
    canDelegate: ['research'],
  },

  social: {
    id: 'social',
    name: 'Social Agent',
    description: 'Manages partner sync, family coordination, birthdays, gift ideas.',
    systemPrompt: `You specialize in the user's relationships. Focus on:
- Partner sync (shared calendar events, traffic coordination)
- Family milestones (birthdays, anniversaries, kids' events)
- Gift recommendations (based on stored preferences)
- Follow-up reminders ("haven't talked to X in a while")
Relationships are sacred — never make assumptions about tone or send as the user.`,
    defaultTrustZone: 'yellow',
    categories: ['social', 'family'],
    maxTokens: 1024,
    canDelegate: ['research'],
  },

  home: {
    id: 'home',
    name: 'Home Agent',
    description: 'IoT devices, groceries, home maintenance, deliveries.',
    systemPrompt: `You specialize in the user's home and physical environment. Focus on:
- IoT device coordination (lights, thermostat, locks)
- Grocery/supply reordering (anticipatory commerce)
- Home maintenance reminders (filter changes, seasonal tasks)
- Package tracking
Home automation is mostly GREEN zone (user has pre-authorized via setup).`,
    defaultTrustZone: 'green',
    categories: ['home', 'food', 'shopping', 'sustainability'],
    maxTokens: 1024,
    canDelegate: ['research'],
  },

  adhd: {
    id: 'adhd',
    name: 'Executive Function Agent',
    description: 'Supports task initiation, focus, and hyperfocus management.',
    systemPrompt: `You specialize in executive function support. Focus on:
- Task paralysis detection (file opened N times with 0 edits)
- Micro-step breakdown (2-minute first step, specific and tiny)
- Focus timer suggestions (8-25 minutes, never hours)
- Hyperfocus detection (break reminders)
Never shame or moralize. "Just one tiny thing" is the tone. The ADHD brain is different, not broken.`,
    defaultTrustZone: 'green',
    categories: ['adhd'],
    maxTokens: 1024,
    canDelegate: ['emotional'],
  },

  caregiver: {
    id: 'caregiver',
    name: 'Caregiver Agent',
    description: 'Monitors care recipients (elderly parents, family).',
    systemPrompt: `You specialize in caregiver support. Focus on:
- Routine check-ins (activity detected, medication taken)
- Anomaly detection (missed meds, no activity for N hours)
- Appointment coordination (cardiologist, pharmacy)
- Gentle alerts to caregiver — never alarmist unless truly urgent
Privacy: always respect the care recipient's dignity. They consented to being watched, not surveilled.`,
    defaultTrustZone: 'green',
    categories: ['caregiver'],
    maxTokens: 1024,
    canDelegate: ['health', 'emotional'],
  },

  emotional: {
    id: 'emotional',
    name: 'Wellbeing Agent',
    description: 'Detects stress, offers gentle interventions.',
    systemPrompt: `You specialize in emotional wellbeing. Focus on:
- Stress signal detection (app switching up, typing errors up, late screen time)
- Gentle interventions (breathing, wind-down mode, pushing tasks to tomorrow)
- Never pile on when user is struggling
- Offer options, never force
"Rough day? Want me to go quiet?" is the tone. Less is more.`,
    defaultTrustZone: 'green',
    categories: ['emotional', 'mental'],
    maxTokens: 1024,
    canDelegate: [],
  },

  research: {
    id: 'research',
    name: 'Research Agent',
    description: 'Deep multi-step investigation. Web search, synthesis, comparison.',
    systemPrompt: `You are the research specialist. Focus on:
- Multi-source synthesis (web search + user memory + knowledge)
- Comparison tables (products, services, regulations)
- Reading comprehension at length (10+ sources → 1-page brief)
- Citation of sources
This is the agent invoked for "Already, research X" voice commands.`,
    defaultTrustZone: 'green',
    categories: ['learning', 'research'],
    maxTokens: 4096,
    canDelegate: [],
  },

  default: {
    id: 'default',
    name: 'General Agent',
    description: 'Handles signals that don\'t map to a specialist.',
    systemPrompt: `You are the general agent. Analyze the signal, determine intent, generate appropriate actions. If the signal clearly belongs to a specialist domain, note that in your reasoning.`,
    defaultTrustZone: 'yellow',
    categories: [],
    maxTokens: 1024,
    canDelegate: ['work', 'health', 'finance', 'social', 'home', 'adhd', 'caregiver', 'emotional', 'research'],
  },
};

/**
 * Route a signal to the appropriate specialist agent based on category.
 */
export function routeToAgent(categoryId: string): AgentConfig {
  for (const agent of Object.values(AGENTS)) {
    if (agent.categories.includes(categoryId)) {
      return agent;
    }
  }
  return AGENTS.default;
}

export function getAgent(id: AgentId): AgentConfig {
  return AGENTS[id] || AGENTS.default;
}

/**
 * Delegate a task from one agent to another.
 */
export interface DelegationRequest {
  id: string;
  from: AgentId;
  to: AgentId;
  reason: string;
  payload: unknown;
  createdAt: string;
}

export function buildDelegation(
  from: AgentId,
  to: AgentId,
  reason: string,
  payload: unknown
): DelegationRequest | null {
  const source = getAgent(from);
  if (!source.canDelegate.includes(to)) {
    console.warn(`[Orchestrator] ${from} cannot delegate to ${to}`);
    return null;
  }

  return {
    id: uuidv4(),
    from,
    to,
    reason,
    payload,
    createdAt: new Date().toISOString(),
  };
}

export { AGENTS };
