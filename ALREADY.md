# ALREADY -- Technical Documentation

**Zero-Prompt Proactive AI Life Operating System**

Version 1.0.0 | Last updated: April 2026

---

## Table of Contents

1. [What is ALREADY](#1-what-is-already)
2. [Why ALREADY Exists](#2-why-already-exists)
3. [Architecture Overview](#3-architecture-overview)
4. [The Trust Zone System](#4-the-trust-zone-system)
5. [The AI Pipeline](#5-the-ai-pipeline)
6. [Signal Types](#6-signal-types)
7. [Tech Stack](#7-tech-stack)
8. [Database Schema](#8-database-schema)
9. [Integrations](#9-integrations)
10. [WebSocket Protocol](#10-websocket-protocol)
11. [Mobile App Architecture](#11-mobile-app-architecture)
12. [API Reference](#12-api-reference)
13. [Demo Mode](#13-demo-mode)
14. [Roadmap](#14-roadmap)
15. [Business Model](#15-business-model)
16. [Go-to-Market](#16-go-to-market)
17. [Running Locally](#17-running-locally)

---

## 1. What is ALREADY

ALREADY is a proactive AI life operating system. It watches your digital life -- email, calendar, health data, financial data, sensor data, location, behavioral patterns -- and takes action before you even think to ask. No prompts. No chatbot. No "Hey Siri." ALREADY acts first, then tells you what it did.

The tagline: **"Life, handled."**

This is a paradigm shift in how humans interact with AI. Every AI product on the market today is reactive: you type a prompt, you get a response. ALREADY inverts this entirely. It operates on a continuous signal-process-act loop. Data flows in from your life, Claude reasons about it with full context awareness, and actions are generated, routed through a trust system, and either executed automatically or queued for your review.

Think of it as Jarvis for your phone. An email about a morning meeting arrives at midnight. ALREADY reads it, cross-references your calendar, checks the weather, optimizes your route, sets your alarm, summarizes the 42-page deck, and drafts a reply -- all before you wake up. You open your phone and see: "Life, handled."

The core insight: you are currently the operating system of your own life. You are the router between 80+ apps that do not talk to each other. ALREADY replaces you in that role.

---

## 2. Why ALREADY Exists

### The Problem

Modern life runs on dozens of disconnected applications. Your email does not know about your calendar. Your calendar does not know about the weather. The weather app does not know about your commute. Your maps app does not know about the meeting you are driving to. You are the glue -- the human middleware -- manually transferring context between systems.

This creates three failure modes:

1. **Missed connections**: An email about a 7 AM meeting arrives at 11 PM. You do not check email before bed. You oversleep. The information was there -- but the systems did not coordinate.

2. **Cognitive overload**: A person managing their health, finances, work, family, home, and personal goals across separate apps is performing the job of an air traffic controller with no radar screen.

3. **Reactive-only AI**: Every AI assistant today waits for you to ask. Siri, Alexa, ChatGPT -- they are all pull-based. You must formulate the right question at the right time. This is the wrong model for life management.

### The Insight

The next evolution of AI is not better chatbots. It is autonomous life management. The shift from reactive to proactive. From "ask and answer" to "watch, reason, and act."

ALREADY exists to be the first product that fully embodies this shift. It does not wait for prompts. It watches everything, thinks about everything, and handles what it can -- with a trust system that ensures you stay in control.

---

## 3. Architecture Overview

```
+----------------------------------------------------------+
|                    ALREADY SYSTEM                         |
+----------------------------------------------------------+
|                                                          |
|  +------------------+          +---------------------+   |
|  |  Expo/RN Mobile  |  WS/REST |  Express Server     |   |
|  |  App (TypeScript) | <------> | (TypeScript)        |   |
|  |                  |          |                     |   |
|  |  +------------+  |          |  +-----------------+ |   |
|  |  | SplashScreen|  |          |  | Routes          | |   |
|  |  | FeedScreen  |  |          |  |  /api/auth      | |   |
|  |  | ActionsScr  |  |          |  |  /api/signals   | |   |
|  |  | SettingsScr |  |          |  |  /api/actions   | |   |
|  |  +------------+  |          |  +-----------------+ |   |
|  |                  |          |                     |   |
|  |  +------------+  |          |  +-----------------+ |   |
|  |  | Components  |  |          |  | AI Pipeline     | |   |
|  |  |  SignalCard |  |  signal  |  |                 | |   |
|  |  |  ActionRes  |  |  .new    |  |  Signal Input   | |   |
|  |  |  ThinkDots  |  | <-----  |  |       |         | |   |
|  |  |  StatsBar   |  |          |  |  Context Gather | |   |
|  |  |  VoiceFAB   |  | thinking |  |  (Weather,Cal,  | |   |
|  |  +------------+  |  .step   |  |   Maps)         | |   |
|  |                  | <-----  |  |       |         | |   |
|  |  +------------+  |          |  |  Claude API     | |   |
|  |  | Zustand     |  | action  |  |  (Streaming +   | |   |
|  |  | signalStore |  | .created|  |   tool_use)     | |   |
|  |  +------------+  | <-----  |  |       |         | |   |
|  |                  |          |  |  Trust Router   | |   |
|  |  +------------+  | stats   |  |       |         | |   |
|  |  | useWebSocket|  | .updated|  |  Action Exec   | |   |
|  |  +------------+  | <-----  |  +-----------------+ |   |
|  +------------------+          +---------------------+   |
|                                         |                |
|                                +--------+--------+       |
|                                |   Integrations  |       |
|                                |                 |       |
|                                | Gmail (OAuth)   |       |
|                                | Calendar (API)  |       |
|                                | Weather (OWM)   |       |
|                                | Maps (Google)   |       |
|                                | Mock (Demo)     |       |
|                                +-----------------+       |
|                                         |                |
|                                +--------+--------+       |
|                                |   PostgreSQL     |       |
|                                |   (Supabase)     |       |
|                                |   18 tables      |       |
|                                +-----------------+       |
+----------------------------------------------------------+
```

### Data Flow

```
Signal arrives (email, sensor, timer, integration)
  |
  v
Signal Ingestion (POST /api/signals or Gmail poll or mock timer)
  |
  v
Context Enrichment (parallel)
  +-- Weather API --> current conditions, rain forecast
  +-- Calendar API --> next 24h events
  +-- Maps API --> route options with traffic
  |
  v
Claude API (streaming, model: claude-3-haiku)
  +-- System prompt: ALREADY proactive life OS persona
  +-- User prompt: signal data + enriched context
  +-- tool_use: generate_actions tool for structured output
  +-- Streams thinking steps --> WS thinking.step messages
  |
  v
Trust Router
  +-- Check category trust score (user_category_trust table)
  +-- Check action type (inherently safe? sensitive?)
  +-- Apply user overrides
  +-- Assign zone: green | yellow | red
  |
  v
Action Execution
  +-- Green zone --> auto-execute, emit action.executed
  +-- Yellow zone --> queue for review, emit action.created
  +-- Red zone --> log only, never execute
  |
  v
WebSocket Broadcast
  +-- signal.new, thinking.step, action.created,
  +-- action.executed, stats.updated
  |
  v
Mobile App renders in real-time with animations
```

---

## 4. The Trust Zone System

The trust zone system is the core mechanism that solves the autonomy-versus-control problem. AI that does everything without asking is terrifying. AI that asks about everything is useless. The trust zone system threads the needle.

### The Three Zones

| Zone | Color | Behavior | Label in UI |
|------|-------|----------|-------------|
| **Green** (auto) | `#30D158` | Execute immediately, notify after the fact | "Done" |
| **Yellow** (review) | `#FF9F0A` | Prepare the action, present for user approval | "Approve" |
| **Red** (never) | `#FF375F` | Log only, never execute, never suggest execution | -- |

### Trust Score Mechanics

Each user has a per-category trust score stored in the `user_category_trust` table, ranging from 0.000 to 1.000. The score determines default zone routing:

- **trust_score > 0.8**: High trust. Claude's suggested zone is respected. Green-zone actions execute automatically.
- **trust_score 0.4 - 0.8**: Medium trust. Green suggestions are downgraded to yellow. Yellow and red are kept as-is.
- **trust_score < 0.4**: Low trust. Everything routes to yellow or red. Nothing auto-executes.

### Trust Router Algorithm

The trust router (`server/src/services/ai/trustRouter.ts`) applies this logic in order:

1. **User explicit override wins**: If the user has manually set a category to a specific zone, that zone is used unconditionally.

2. **Sensitive category guard**: Categories in the `ALWAYS_YELLOW_OR_RED` set (`finance`, `legal`, `sensitive_comms`) can never be green-zoned, even if Claude suggests green. They are capped at yellow.

3. **Inherently safe actions**: Action types in the `ALWAYS_GREEN_ACTIONS` set (`set_alarm`, `optimize_route`, `activate_dnd`, `set_reminder`, `activate_night_mode`, `charge_reminder`, `hold_notifications`, `start_focus_playlist`, `set_timer`) are green-zoned if category trust is at least 0.5.

4. **Trust-based routing**: For everything else, the category trust score determines the ceiling as described above.

### The Feedback Loop

Trust scores are not static. Every user interaction feeds back into the system:

- **Approve** an action --> `approved_count` increments, trust score nudges up
- **Dismiss** an action --> `dismissed_count` increments, trust score nudges down
- **Ignore** a push notification --> logged as `ignored_push` in `action_feedback`
- **Edit** a draft before sending --> logged as `edited`, diff stored for learning

Over time, categories the user consistently approves drift toward green zone. Categories with frequent dismissals drift toward red. The system learns what each specific user trusts it to handle.

### Final Score Computation

Each action receives a `finalScore` computed as a weighted composite:

```
finalScore = urgency * 0.5 + confidence * 0.5
```

In the full production version, this expands to:

```
finalScore = urgency * 0.3 + confidence * 0.3 + impact * 0.2 + preference * 0.2
```

The final score is used for prioritization and display ordering, not for zone routing (which is handled by the trust system).

---

## 5. The AI Pipeline

The AI pipeline is the brain of ALREADY. It lives in `server/src/services/ai/` and consists of four modules: `pipeline.ts`, `claude.ts`, `prompts.ts`, and `trustRouter.ts`.

### Step-by-Step Flow

#### Step 1: Signal Ingestion

A signal enters the system via one of three paths:
- **REST API**: `POST /api/signals` with `sourceType`, `signalType`, `categoryId`, `payload`
- **Gmail polling**: The Gmail integration polls every 60 seconds, parses new unread emails, and creates signals
- **Mock generator**: `POST /api/signals/demo` starts a timer that fires mock signals every 8 seconds

Each signal is assigned a UUID and wrapped in a `SignalInput`:

```typescript
interface SignalInput {
  id: string;
  userId: string;
  sourceType: string;   // 'email', 'health', 'finance', 'behavioral', 'caregiver'
  signalType: string;   // 'email.received', 'health.anomaly', etc.
  categoryId: string;   // references categories table
  payload: any;         // raw signal data
  urgencyScore?: number;
}
```

#### Step 2: Context Enrichment

The `gatherContext()` function runs three enrichment queries in parallel using `Promise.allSettled`:

1. **Weather**: Calls OpenWeatherMap (or returns mock data) for current conditions and 12-hour hourly forecast with rain probability
2. **Calendar**: If Google OAuth is connected, fetches the next 24 hours of calendar events with attendees and locations
3. **Maps/Routes**: For work or travel category signals, fetches alternative routes with traffic data

The enriched context object looks like:

```typescript
{
  timezone: 'America/Los_Angeles',
  currentTime: '2026-04-14T08:30:00.000Z',
  weather: 'Weather: 52 F, light rain. Rain expected: 6 AM (85%), 7 AM (70%)',
  calendar: 'Upcoming events (next 24h):\n- 7:00 AM: Q2 Board Review (with sarah@company.com)',
  routes: 'Best route: El Camino Real (30 min, 14.7 mi). Saves 12 min vs I-101 S (+12 min delay).'
}
```

#### Step 3: Claude Reasoning with Streaming

The `processSignalWithClaude()` function in `claude.ts` calls the Anthropic SDK with streaming enabled:

- **Model**: `claude-3-haiku-20240307`
- **Max tokens**: 2048
- **System prompt**: The ALREADY persona (see below)
- **Tools**: The `generate_actions` tool for structured output
- **Messages**: A single user message built by `buildPrompt()` containing the signal data, user context, and signal-type-specific instructions

The stream is consumed event by event. Text deltas are inspected for lines that look like reasoning steps (starting with a number, bullet, or arrow). These are emitted as `thinking.step` WebSocket events in real-time, which power the live animation in the mobile app.

#### Step 4: Structured Action Generation via tool_use

Claude is provided with one tool called `generate_actions`. Its schema:

```typescript
{
  name: 'generate_actions',
  input_schema: {
    type: 'object',
    properties: {
      actions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            actionType: { type: 'string' },    // 'set_alarm', 'draft_email', etc.
            title: { type: 'string' },          // 'Alarm set 5:45 AM'
            subtitle: { type: 'string' },       // 'Based on 7 AM meeting'
            description: { type: 'string' },    // detailed if needed
            urgency: { type: 'number' },        // 0-10
            confidence: { type: 'number' },     // 0-10
            suggestedZone: { enum: ['green', 'yellow', 'red'] },
            icon: { type: 'string' },           // emoji
          },
          required: ['actionType', 'title', 'urgency', 'confidence', 'suggestedZone', 'icon']
        }
      }
    },
    required: ['actions']
  }
}
```

When the stream completes, the final message is inspected for `tool_use` blocks. The `generate_actions` tool's input contains the structured array of actions.

#### Step 5: Trust Zone Routing

Each generated action is passed through `routeToZone()` along with the category ID and the user's trust configuration. The function returns `green`, `yellow`, or `red`. Green-zone actions are immediately marked `auto_completed`. Yellow-zone actions are marked `awaiting_review`.

#### Step 6: WebSocket Broadcasting

Every step emits events on the global `pipelineEvents` EventEmitter:
- `signal.new` -- when the signal arrives
- `thinking.step` -- each reasoning line from Claude
- `action.created` -- each action after trust routing
- `action.executed` -- when a green-zone action auto-completes
- `stats.updated` -- aggregate counters after all actions are created

### The Claude System Prompt

The full system prompt used for every signal:

```
You are ALREADY, a proactive AI life operating system. You receive signals
from a user's digital life (emails, calendar, sensors, health data,
financial data) and must determine what proactive actions to take.

## Your Role
- Analyze incoming signals with full context awareness
- Cross-reference multiple data sources to make smart decisions
- Generate specific, actionable items -- not vague suggestions
- Think step-by-step, showing your reasoning process
- Assign each action a trust zone based on sensitivity

## Trust Zones
- GREEN (auto-execute): Low-risk, routine actions the user would always
  want (alarms, route optimization, DND, reminders)
- YELLOW (review): Moderate actions that need user approval (email drafts,
  purchase orders, schedule changes)
- RED (never-touch): High-sensitivity actions that must never be automated
  (financial transfers, sensitive communications, legal decisions)

## Response Format
For each signal, think through your reasoning step by step, then generate
structured actions using the provided tools.

Be specific with times, names, and details. Don't say "set an alarm" --
say "Set alarm for 5:45 AM (75 min before 7 AM meeting with Sarah Chen)."

Be concise in your thinking but thorough in your analysis. Cross-reference
calendar, weather, traffic, and user patterns when relevant.
```

### Signal-Specific Prompt Templates

The `SIGNAL_PROMPTS` map in `prompts.ts` provides additional instructions per signal type:

| Signal Type Key | Focus |
|----------------|-------|
| `email.received` | Time-sensitive content, required actions, calendar conflicts, attachments, draft replies |
| `health.anomaly` | Behavioral changes, preventive actions, schedule adjustments, gentle framing |
| `sensor.context_shift` | User activity inference, device settings, notification filtering |
| `finance.price_change` | Amount analysis, competitive alternatives, yellow/red zone only |
| `adhd.task_paralysis` | Micro-step breakdown, short timers, distraction removal, encouraging tone |
| `caregiver.routine_check` | Routine status, medication adherence, health metrics, avoid false alarms |
| `emotional.stress_detected` | Gentle acknowledgment, task deferral, wind-down activation, reduced info load |

---

## 6. Signal Types

ALREADY processes 16 signal types in the demo, grouped into five categories. Each signal represents a class of real-world data that flows into the system.

### Proactive Intelligence

| # | Signal | Source | Description | Example Actions |
|---|--------|--------|-------------|-----------------|
| 1 | Email Received | Gmail | Incoming email parsed for meetings, deadlines, attachments | Set alarm, umbrella reminder, route optimization, deck summary, draft reply |
| 2 | Health Anomaly | Prediction Engine | Sleep, screen time, and typing patterns degrade | Order supplements, clear schedule buffer, move wind-down earlier |
| 3 | Sensor Context Shift | Phone Sensors | Accelerometer, ambient light, audio, screen position change | Night mode, charge reminder, hold non-urgent notifications |

### Relationship & Social

| # | Signal | Source | Description | Example Actions |
|---|--------|--------|-------------|-----------------|
| 4 | Partner Sync | Partner's ALREADY | Partner stuck in traffic, shared plans affected | Push dinner reservation, text partner |
| 10 | Collective Intelligence | Hive Mind | Anonymized patterns from similar users | Surface optional insights, preserve personal patterns |

### Financial & Commerce

| # | Signal | Source | Description | Example Actions |
|---|--------|--------|-------------|-----------------|
| 5 | Negotiation Agent | Bank/Finance | Bill price increase detected | Call retention line, negotiate rate, save money |
| 8 | Anticipatory Commerce | Purchase History | Predicted stockout of regularly purchased item | Auto-reorder at lower price |

### Autonomous Operations

| # | Signal | Source | Description | Example Actions |
|---|--------|--------|-------------|-----------------|
| 6 | Ghost Mode | Gmail (overnight) | Urgent email arrives while user sleeps | Draft reply in user's voice, attach relevant docs, queue for morning review |
| 7 | Aspirations Engine | Goals + Calendar | Gap detected in schedule matching a stated goal | Queue learning session in open time slot |
| 9 | Context-Aware Presence | GPS + Calendar | Arrival at airport detected | Surface boarding pass, flight status, destination weather |
| 13 | Document Vault | Email Attachments | New insurance card detected in email | Parse document, update vault, link to upcoming appointment |

### Health & Wellbeing

| # | Signal | Source | Description | Example Actions |
|---|--------|--------|-------------|-----------------|
| 11 | ADHD Mode | Behavioral Tracking | Task paralysis detected (file opened 4 times, 0 edits) | Break into micro-steps, set short timer, start focus playlist |
| 12 | Caregiver Dashboard | Care Recipient's Phone | Morning routine check for elderly parent | Report routine status, medication streak, appointment reminders |
| 14 | Emotional Intelligence | Multi-input Stress | App switching, typing errors, late screen time spike | Defer non-urgent tasks, activate wind-down, offer breathing exercise |
| 15 | Healthcare Loop | Prescription Tracking | Medication running low, refill chain needed | Pharmacy pickup reminder, lab work scheduling, appointment prep |

### Life Transitions

| # | Signal | Source | Description | Example Actions |
|---|--------|--------|-------------|-----------------|
| 16 | Life Change Detection | Browsing + Email | Apartment search patterns + lease ending signals | Generate moving checklist, flag key dates, utility transfer tips |

---

## 7. Tech Stack

### Mobile App

| Technology | Purpose | Why |
|-----------|---------|-----|
| **React Native + Expo** | Cross-platform mobile framework | Single codebase for iOS/Android/web. Expo simplifies build tooling and OTA updates. |
| **TypeScript** | Type safety | Shared types between app and server. Catch errors at compile time. |
| **React Navigation** (Bottom Tabs) | Screen navigation | Industry standard. Bottom tab pattern matches the Feed / Actions / Settings IA. |
| **React Native Reanimated** | Animations | 60fps animations on the UI thread. Powers the thinking dots, signal card fade-ins, pulsing glow on splash screen. |
| **Zustand** | State management | Minimal boilerplate. Direct store access outside React components (used in WebSocket handler). No providers needed. |
| **Expo Linear Gradient** | Gradient rendering | Used for the "A" logo, splash screen button, and feed header branding. |
| **Expo Haptics** | Haptic feedback | Planned for action approve/dismiss interactions. |

### Server

| Technology | Purpose | Why |
|-----------|---------|-----|
| **Node.js + Express** | HTTP server | Lightweight, fast, huge ecosystem. Simple middleware chain for auth and routing. |
| **TypeScript** | Type safety | Shared types with the app via the `shared/` workspace. |
| **WebSocket (ws)** | Real-time streaming | Streams thinking steps and action results to the app with sub-100ms latency. |
| **Anthropic SDK** | Claude API client | Official SDK with native streaming support and tool_use. |
| **googleapis** | Gmail + Calendar | Official Google API client for OAuth, email fetching, and calendar reads. |
| **uuid** | ID generation | UUIDv4 for all entity IDs (signals, actions, etc.). |
| **dotenv** | Environment config | Loads API keys and secrets from `.env` files. |

### AI

| Technology | Purpose | Why |
|-----------|---------|-----|
| **Claude 3 Haiku** | Reasoning engine | Fast (sub-second first token), cheap, good enough for signal analysis. Upgradeable to Sonnet/Opus for complex reasoning. |
| **Streaming** | Real-time thinking | Each reasoning step streams to the app as it is generated, powering the live animation. |
| **tool_use** | Structured output | Forces Claude to return actions in a strict JSON schema via the `generate_actions` tool. No parsing ambiguity. |

### Database

| Technology | Purpose | Why |
|-----------|---------|-----|
| **PostgreSQL 16+** | Primary data store | Robust, supports JSONB for flexible payloads, BYTEA for encrypted data, arrays for tags. |
| **Supabase** | Hosted PostgreSQL | Free tier, zero setup, built-in auth, real-time subscriptions available if needed. |

### Integrations

| Technology | Purpose | Why |
|-----------|---------|-----|
| **OpenWeatherMap** | Weather data | Free tier provides current conditions and hourly forecast. Falls back to mock data when no API key is set. |
| **Google Maps Directions API** | Route optimization | Returns multiple routes with traffic-aware duration. Falls back to mock routes. |
| **Gmail API** | Email ingestion | Polls for unread messages, parses headers/body/attachments, creates signals for the pipeline. |
| **Google Calendar API** | Context enrichment | Reads next 24 hours of events to provide temporal context to Claude. |

### Project Structure

The project uses npm workspaces with three packages:

```
/Users/nahom/already/
  app/                  # Expo React Native application
    App.tsx             # Root: splash -> tab navigator
    app.json            # Expo config (bundle ID: ai.already.app)
    src/
      types.ts          # App-local type re-exports
      constants.ts      # App-local constant re-exports
      theme/index.ts    # Color palette, spacing, font sizes, border radii
      components/       # SignalCard, ActionResult, ThinkingDots, StatsBar, VoiceFAB
      screens/          # SplashScreen, FeedScreen, ActionsScreen, SettingsScreen
      stores/           # Zustand signalStore
      hooks/            # useWebSocket
  server/               # Express + WebSocket backend
    src/
      index.ts          # Server entry: Express + WS setup
      config/index.ts   # Environment variable loader
      routes/           # auth.ts, signals.ts, actions.ts
      services/
        ai/             # pipeline.ts, claude.ts, prompts.ts, trustRouter.ts
        integrations/   # gmail.ts, calendar.ts, weather.ts, maps.ts, mock.ts
      ws/handler.ts     # WebSocket connection manager + event relay
      db/migrations/    # 001_initial.sql (full schema)
  shared/               # Shared between app and server
    types.ts            # Zone, Signal, Action, Stats, WSMessage
    constants.ts        # ZONE_STYLES, DEMO_SIGNALS (all 16)
```

---

## 8. Database Schema

The database schema (`server/src/db/migrations/001_initial.sql`) defines 18 tables organized into functional groups. The schema is designed for PostgreSQL 16+.

### Table Reference

#### Users & Auth

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `users` | User accounts | `id` (UUID PK), `email`, `display_name`, `timezone`, `trust_score` (global 0-1), `plan` (free/pro/family/enterprise) |
| `devices` | Registered devices | `user_id` (FK), `platform` (ios/android/web/watch), `device_token`, `model`, `os_version` |

#### Life Categories & Preferences

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `categories` | 27 life categories | `id` (text PK, e.g. 'work'), `name`, `icon`, `color`, `display_order`. Seeded with INSERT statements. |
| `preference_rules` | Per-category automation rules | `category_id` (FK), `label`, `default_zone` (green/yellow/red) |
| `user_preferences` | User overrides for rules | `user_id` + `rule_id` (unique), `enabled`, `zone_override` |
| `user_category_trust` | Per-user per-category trust scores | `user_id` + `category_id` (composite PK), `trust_score` (0-1), `total_actions`, `approved_count`, `dismissed_count`, `auto_count` |

#### Data Sources

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `integrations` | Connected services (Gmail, Calendar, etc.) | `user_id` + `source_type` (unique), `status`, `oauth_token_enc`, `refresh_token_enc`, `scopes[]`, `last_sync_at`, `sync_cursor` |

#### Signals & Actions (Core Loop)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `signals` | Raw ingested data | `user_id`, `source_type`, `signal_type`, `category_id`, `payload_enc` (BYTEA, encrypted), `payload_hash` (dedup), `entities` (JSONB), `urgency_score`, `processed` |
| `actions` | Generated actions | `user_id`, `category_id`, `trigger_signal_ids[]`, `trigger_type`, `action_type`, `title`, `subtitle`, `description`, `preview_content`, 4 scoring fields, `zone` (green/yellow/red), `status` (8 states), `scheduled_for`, `expires_at` |
| `action_feedback` | User feedback on actions | `action_id`, `feedback_type` (approved/dismissed/edited/overridden/ignored_push/opened_widget/expanded_card/snoozed/reported_wrong), `edit_diff` (JSONB), `response_time_ms` |

#### Intelligence Layer

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `user_memory` | Long-term structured memory | `memory_type` (entity/pattern/preference/fact), `key` (e.g. 'commute_time_avg'), `value` (JSONB), `embedding_id` (vector DB ref), `confidence`, `source_count` |
| `behavioral_patterns` | Detected user patterns | `pattern_type` (daily_routine/weekly_cycle/response_habit/spending_pattern), `pattern_data` (JSONB), `confidence`, `sample_size` |

#### Specialized Features

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `document_vault` | Stored important documents | `doc_type`, `title`, `issuer`, `doc_data_enc` (BYTEA), `extracted_fields` (JSONB), `expires_at`, `reminder_days` |
| `caregiver_links` | Caregiver-recipient connections | `caregiver_id`, `care_recipient_id`, `relationship`, `permissions[]` |
| `caregiver_checkins` | Care recipient status updates | `link_id`, `checkin_type`, `details` (JSONB) |
| `prescriptions` | Medication tracking | `medication_name`, `dosage`, `frequency`, `pharmacy_name`, `pills_remaining`, `refills_remaining`, `next_refill_date`, `lab_work_due` |
| `adhd_patterns` | Executive function support data | `pattern_type` (task_paralysis/hyperfocus/time_blindness/decision_paralysis/initiation_failure), `context` (JSONB), `intervention`, `outcome` |
| `emotional_state` | Emotional state tracking | `state` (calm/focused/stressed/anxious/frustrated/energized/fatigued), `confidence`, `signals` (JSONB), `intervention` |
| `life_transitions` | Major life event detection | `transition_type` (moving/new_job/new_baby/divorce/retirement/college/marriage), `confidence`, `checklist` (JSONB), `status`, `target_date` |

#### Operations

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `scheduled_jobs` | Recurring system jobs | `job_type`, `cron_expression`, `timezone`, `enabled`, `config` (JSONB) |
| `audit_log` | Full transparency trail | `event_type`, `action_id`, `details` (JSONB), `ip_address`, `device_id` |
| `notifications` | Push/in-app notification tracking | `action_id`, `channel` (push/widget/in_app/watch/email_digest), `status` (pending/sent/delivered/opened/dismissed) |
| `widget_state` | iOS/Android widget data | `widget_type`, `cards` (JSONB) |

### Key Indexes

- `idx_signals_user_unprocessed` -- partial index for unprocessed signals (the hot path)
- `idx_signals_user_created` -- descending time index for signal history
- `idx_actions_user_status` -- action lookup by status
- `idx_actions_user_zone` -- action lookup by zone and status
- `idx_actions_scheduled` -- partial index for pending scheduled actions
- `idx_feedback_user` -- feedback history per user
- `idx_vault_expiry` -- partial index on document expiry dates

### Auto-update Triggers

Five tables (`users`, `user_preferences`, `actions`, `user_memory`, `integrations`) have `BEFORE UPDATE` triggers that automatically set `updated_at = now()` via the `update_modified_column()` function.

### The Core Data Loop

```
signals --> pipeline --> actions --> feedback --> user_category_trust --> trust_router
    ^                                                                         |
    |_________________________________________________________________________|
                        (trust scores influence future routing)
```

---

## 9. Integrations

### Gmail (OAuth + Polling)

**File**: `server/src/services/integrations/gmail.ts`

**Authentication**: Google OAuth 2.0 with offline access. Scopes: `gmail.readonly`, `calendar.readonly`, `userinfo.email`. The OAuth flow is initiated via `GET /api/auth/google`, which returns an auth URL. After user consent, the callback at `GET /api/auth/google/callback` exchanges the code for tokens and starts polling.

**Polling mechanism**: `startGmailPolling()` runs every 60 seconds (configurable). Each poll:
1. Lists unread messages from the last 24 hours (`is:unread newer_than:1d`)
2. Fetches full message content for each (headers, body, attachments)
3. Deduplicates against a local `processedIds` Set
4. Parses the email: extracts From, To, Subject, body (prefers text/plain, falls back to stripped HTML, truncated to 2000 chars), and attachment metadata
5. Categorizes the email by subject/sender keywords (work, finance, healthcare, travel, shopping, documents)
6. Creates a `SignalInput` and sends it through the AI pipeline

**Email body extraction**: Handles multipart MIME recursively. Decodes base64url content. For HTML-only emails, strips tags and collapses whitespace.

### Calendar (Context Enrichment)

**File**: `server/src/services/integrations/calendar.ts`

**Purpose**: Provides temporal context to Claude. Not a signal source itself -- it enriches other signals.

**Implementation**: `getUpcomingEvents()` queries the Google Calendar API for the primary calendar, returning events in the next 24 hours (configurable). Returns structured `CalendarEvent` objects with id, summary, description, location, start/end times, attendees, and all-day flag.

**Context formatting**: `getCalendarContext()` produces a human-readable string like:

```
Upcoming events (next 24h):
- 7:00 AM: Q2 Board Review (with sarah@company.com) at Conference Room A
- 12:00 PM: Lunch with David
```

This string is injected into the Claude prompt as part of the user context.

### Weather (OpenWeatherMap)

**File**: `server/src/services/integrations/weather.ts`

**API**: OpenWeatherMap One Call API 3.0 with imperial units. Default location: San Francisco (37.7749, -122.4194).

**Data returned**:
- Current conditions: temperature, feels-like, humidity, description, icon emoji
- Hourly forecast: next 12 hours with temperature, description, rain probability percentage
- Weather alerts (if any)

**Context formatting**: `getWeatherContext()` produces a string summarizing conditions and rain forecast:

```
Weather: 52 F, light rain. Rain expected: 6 AM (85%), 7 AM (70%)
```

**Fallback**: If no API key is configured, returns mock weather data (light rain, 52 F) so the demo works without external services.

### Maps (Google Directions)

**File**: `server/src/services/integrations/maps.ts`

**API**: Google Maps Directions API with `alternatives=true` and `departure_time=now` for traffic-aware routing.

**Data returned**: Array of `RouteOption` objects, each with route name (e.g. "I-101 S"), duration with traffic, distance, and traffic delay.

**Context formatting**: `getRouteContext()` identifies the fastest and slowest routes and produces:

```
Best route: El Camino Real (30 min, 14.7 mi). Saves 12 min vs I-101 S (+12 min delay).
```

**Fallback**: If no API key is configured, returns mock routes (I-101 S at 42 min with 12 min delay, El Camino Real at 30 min with no delay).

### Mock Signal Generator

**File**: `server/src/services/integrations/mock.ts`

**Purpose**: Server-side demo mode. Generates realistic signals at 8-second intervals without requiring any external API connections.

**Signals generated**:
1. Email received (work meeting with deck attachment)
2. Health anomaly (sleep pattern degradation)
3. Finance price change (Comcast bill increase)
4. ADHD task paralysis (file opened 4 times, 0 edits)
5. Caregiver routine check (Mom in Addis Ababa)

Started via `POST /api/signals/demo`, stopped via `DELETE /api/signals/demo`.

---

## 10. WebSocket Protocol

### Connection

The WebSocket server listens at `ws://localhost:3001/ws`. On connection, the server assigns a random client ID and sends a welcome message:

```json
{
  "type": "connected",
  "clientId": "a1b2c3",
  "message": "Connected to ALREADY"
}
```

### Server-to-Client Messages (WSMessage)

```typescript
type WSMessage =
  | { type: 'signal.new'; signal: Signal }
  | { type: 'thinking.step'; signalId: string; text: string }
  | { type: 'action.created'; action: Action }
  | { type: 'action.executed'; actionId: string; result: string }
  | { type: 'stats.updated'; stats: Stats };
```

#### signal.new

Sent when a new signal enters the pipeline. Contains the signal's ID, source type, signal type, and category.

#### thinking.step

Sent for each reasoning step Claude produces while analyzing the signal. These are streamed in real-time as Claude generates them. The `text` field contains one line of reasoning (e.g., "Cross-referencing Calendar -> 7 AM confirmed").

#### action.created

Sent when a new action is generated and routed through the trust system. Contains the full `Action` object with zone assignment and status.

```typescript
interface Action {
  id: string;
  categoryId: string;
  actionType: string;
  title: string;
  subtitle?: string;
  zone: 'green' | 'yellow' | 'red';
  status: 'pending' | 'auto_completed' | 'awaiting_review' | 'approved' |
          'executed' | 'dismissed' | 'expired' | 'failed';
  urgencyScore: number;
  confidenceScore: number;
  createdAt: string;
}
```

#### action.executed

Sent when a green-zone action is auto-completed or when a user approves an action.

#### stats.updated

Sent after all actions for a signal are generated. Contains aggregate counters:

```typescript
interface Stats {
  auto: number;     // green-zone actions executed
  review: number;   // yellow-zone actions awaiting review
  insights: number; // informational items
  saved: number;    // estimated dollars saved
}
```

### Client-to-Server Messages

#### action.approve

```json
{ "type": "action.approve", "actionId": "uuid-here" }
```

Marks the action as approved and triggers execution.

#### action.dismiss

```json
{ "type": "action.dismiss", "actionId": "uuid-here" }
```

Marks the action as dismissed.

### Event Bus Architecture

The WebSocket handler does not process pipeline logic directly. Instead, it subscribes to the global `pipelineEvents` EventEmitter in `pipeline.ts`. When a pipeline event fires, the handler iterates over all connected clients and sends the event as a JSON message. In production, this filters by `userId` to ensure users only receive their own events.

### Client-Side Implementation

The `useWebSocket` hook in the app:
- Connects to `ws://localhost:3001/ws`
- Auto-reconnects with a 3-second delay on disconnection
- Updates the Zustand store's `connected` state
- Routes incoming messages through a `handleMessage` switch that logs events and updates stats
- Exposes a `sendMessage` function for approve/dismiss operations

---

## 11. Mobile App Architecture

### Screen Flow

```
App Launch
  |
  v
SplashScreen
  - "A" logo with pulsing indigo glow (Reanimated)
  - "ALREADY" title + "Life, handled." tagline
  - "See ALREADY Think" gradient button
  - "No signup required" hint
  |  (user taps button)
  v
Tab Navigator (3 tabs)
  |
  +-- Feed (default)
  |     - Header: "A" logo + "ALREADY" + pulsing green "THINKING" dot
  |     - StatsBar: done count, to-approve count, insights count, $ saved
  |     - FlatList of SignalCards (auto-scrolling)
  |     - VoiceFAB (floating mic button, bottom-right)
  |
  +-- Actions
  |     - Placeholder: "Your action history will appear here"
  |
  +-- Settings
        - Placeholder: "Trust zones and integrations coming soon"
```

### Component Hierarchy

```
App
  +-- SplashScreen (conditional, dismissed on tap)
  +-- NavigationContainer (dark theme)
      +-- Tab.Navigator
          +-- FeedScreen
          |     +-- Header (logo + "THINKING" indicator)
          |     +-- StatsBar
          |     |     +-- stat items (auto/review/insights/saved)
          |     +-- FlatList
          |     |     +-- SignalCard (per signal)
          |     |           +-- Header (icon + source + badge)
          |     |           +-- ThinkingDots (animated)
          |     |           +-- Thinking lines (streamed, monospace)
          |     |           +-- ActionResultRow (per result)
          |     |                 +-- icon + text + zone badge
          |     +-- VoiceFAB
          +-- ActionsScreen
          +-- SettingsScreen
```

### Animation System

All animations use React Native Reanimated for UI-thread performance.

**ThinkingDots**: Three small dots (3x3px) that pulse opacity between 0.25 and 0.8 with staggered 200ms delays. Uses `withRepeat` + `withSequence` + `withDelay` + `withTiming`.

**SignalCard entry**: `FadeInUp` entering animation with 350ms duration.

**Thinking lines**: Each line fades in with `FadeInUp` at 150ms duration. Lines appear at 600ms intervals.

**Action results**: Each result row fades in with `FadeInUp`, staggered by 50ms per item, 150ms duration.

**Splash glow**: The "A" logo shadow pulses opacity between 0.1 and 0.25 with 1500ms timing.

**Pulsing dot**: The "THINKING" indicator dot pulses opacity between 0.4 and 1.0 with 1000ms timing.

### Zustand Store Design

The `signalStore` manages the following state:

```typescript
interface SignalState {
  signals: Signal[];          // all signals in the feed
  stats: Stats;               // aggregate counters
  connected: boolean;         // WebSocket connection status
  mode: 'demo' | 'live';     // current operating mode

  addSignal: (signal) => void;
  updateStats: (stats) => void;
  setConnected: (connected) => void;
  setMode: (mode) => void;
  reset: () => void;
}
```

Key design decisions:
- `updateStats` accumulates (adds to existing counts) rather than replacing, because stats arrive incrementally per-signal
- The `saved` field is rounded to 2 decimal places to avoid floating-point display issues
- The store is accessed both inside React components (via hooks) and outside them (in the WebSocket message handler via `useSignalStore.getState()`)

### Theme System

The theme is defined in `app/src/theme/index.ts` with three exports:

**colors**: A flat object of named colors. Background is near-black (`#050508`). Surfaces use low-opacity white overlays. Text has four opacity levels (full, 0.65, 0.3, 0.2). Accent colors: indigo (`#6366F1`), purple (`#A855F7`), green, orange, cyan, pink, violet, red. Zone-specific colors: `zoneAuto` (green), `zoneReview` (orange), `zoneInfo` (cyan).

**spacing**: 6 levels from `xs` (3) to `xxl` (32).

**fontSize**: 12 levels from `micro` (7) to `xxl` (28). The base size is 13.

**borderRadius**: 6 levels from `sm` (3) to `full` (24).

The React Navigation theme uses the same palette:

```typescript
{
  dark: true,
  colors: {
    primary: '#6366F1',
    background: '#050508',
    card: '#0A0A0F',
    text: '#FFFFFF',
    border: 'rgba(255,255,255,0.06)',
    notification: '#FF375F',
  }
}
```

---

## 12. API Reference

### REST Endpoints

#### Health Check

```
GET /api/health
```

Response:
```json
{
  "status": "ok",
  "name": "ALREADY API",
  "version": "1.0.0",
  "timestamp": "2026-04-14T12:00:00.000Z"
}
```

#### Authentication

```
GET /api/auth/google
```

Returns a Google OAuth URL for the user to authorize Gmail + Calendar access.

Response:
```json
{
  "authUrl": "https://accounts.google.com/o/oauth2/v2/auth?..."
}
```

---

```
GET /api/auth/google/callback?code=AUTH_CODE
```

Exchanges the authorization code for tokens. Starts Gmail polling. Returns an HTML success page.

---

```
GET /api/auth/status
```

Response:
```json
{
  "google": "connected"  // or "disconnected"
}
```

#### Signals

```
POST /api/signals
```

Ingest a new signal into the pipeline.

Request body:
```json
{
  "sourceType": "email",
  "signalType": "email.received",
  "categoryId": "work",
  "payload": {
    "from": "Sarah Chen <sarah@company.com>",
    "subject": "Q2 Board Deck",
    "body": "...",
    "attachments": [{"name": "deck.pdf", "pages": 42}]
  }
}
```

Response (202 Accepted):
```json
{
  "signalId": "uuid",
  "status": "processing"
}
```

The signal is processed asynchronously. Results stream over WebSocket.

---

```
POST /api/signals/demo
```

Start server-side demo mode with mock signals.

Request body (optional):
```json
{
  "delayMs": 8000
}
```

Response:
```json
{
  "status": "demo_started",
  "message": "Mock signals will be generated"
}
```

---

```
DELETE /api/signals/demo
```

Stop server-side demo mode.

Response:
```json
{
  "status": "demo_stopped"
}
```

#### Actions

```
GET /api/actions?zone=yellow&status=awaiting_review
```

List actions with optional filters. Sorted by creation time descending.

Response:
```json
{
  "actions": [
    {
      "id": "uuid",
      "categoryId": "work",
      "actionType": "draft_email",
      "title": "Draft reply prepared",
      "subtitle": "Based on email from Sarah Chen",
      "zone": "yellow",
      "status": "awaiting_review",
      "urgencyScore": 7,
      "confidenceScore": 8,
      "finalScore": 7.5,
      "createdAt": "2026-04-14T12:00:00.000Z"
    }
  ]
}
```

---

```
POST /api/actions/:id/approve
```

Approve a yellow-zone action. Triggers execution and broadcasts `action.executed` over WebSocket.

Response:
```json
{
  "action": { "id": "uuid", "status": "approved", ... }
}
```

---

```
POST /api/actions/:id/dismiss
```

Dismiss an action. Updates status to "dismissed".

Response:
```json
{
  "action": { "id": "uuid", "status": "dismissed", ... }
}
```

### WebSocket Messages

See [Section 10: WebSocket Protocol](#10-websocket-protocol) for full message type documentation.

---

## 13. Demo Mode

Demo mode is the primary viral mechanic and the day-one priority. It allows anyone to experience ALREADY without signing up, connecting accounts, or even having a server running.

### Client-Side Demo (Phase 1)

The client-side demo is fully self-contained in the Expo app. No server required.

**Trigger**: User taps "See ALREADY Think" on the splash screen.

**Mechanism**: The `FeedScreen` component loads all 16 signals from `DEMO_SIGNALS` (defined in `shared/constants.ts`). Each signal has a `delay` property (in milliseconds) that determines when it appears:

| Signal | Delay | Cumulative |
|--------|-------|------------|
| 1. Gmail email | 0ms | 0s |
| 2. Health anomaly | 7000ms | 7s |
| 3. Sensor fusion | 12000ms | 12s |
| 4. Partner sync | 16000ms | 16s |
| 5. Negotiation agent | 20000ms | 20s |
| 6. Ghost mode | 25000ms | 25s |
| 7. Aspirations engine | 29000ms | 29s |
| 8. Anticipatory commerce | 33000ms | 33s |
| 9. Context-aware presence | 36500ms | 36.5s |
| 10. Collective intelligence | 40000ms | 40s |
| 11. ADHD mode | 44000ms | 44s |
| 12. Caregiver dashboard | 48000ms | 48s |
| 13. Document vault | 52000ms | 52s |
| 14. Emotional intelligence | 55000ms | 55s |
| 15. Healthcare loop | 59000ms | 59s |
| 16. Life transition | 63000ms | 63s |

The full cascade runs for approximately 63 seconds plus animation time.

**Per-signal animation sequence**:
1. Signal card fades in (350ms)
2. Thinking lines appear one at a time (600ms intervals)
3. After all thinking lines + 400ms pause, action results appear (350ms intervals)
4. Stats update after all results are shown

**Stats accumulation**: As each signal's results animate in, the stats bar updates. The Negotiation Agent signal adds $300 saved, and the Anticipatory Commerce signal adds $2.40 saved.

### Server-Side Demo (Phase 2)

The server-side demo generates real signals through the full AI pipeline. Started via `POST /api/signals/demo`, it fires 5 mock signals at 8-second intervals. Each signal goes through Claude reasoning, context enrichment, and trust routing. Results stream over WebSocket with real thinking steps from Claude (not pre-scripted).

### Why Demo Mode is the Viral Mechanic

The demo is designed to be screen-recordable. A 60-second recording of 16 signals cascading with live thinking animations is the content that goes viral on TikTok and X. No signup friction. No server dependency. The Expo web export (`npx expo export:web`) makes it accessible from any browser. Every social media post links to the demo.

---

## 14. Roadmap

### Phase 1: Screenshotable App + Demo Mode (Completed)

Port the React animation demo to a real React Native app. Client-side demo with all 16 signals. Film it. Post it. The video IS the fundraise.

### Phase 2: Real Backend + AI Pipeline (Completed)

Express server, WebSocket streaming, Claude integration with tool_use, trust router, mock signal generator, REST API for signals and actions.

### Phase 3: Gmail + Calendar Integration (Completed)

Google OAuth flow, Gmail polling (60s), email parsing (MIME, attachments), calendar context enrichment, weather and maps integration, end-to-end email-to-action pipeline.

### Phase 4: Trust, Feedback, ADHD, Caregiver

- **Trust Settings screen**: Per-category green/yellow/red toggles with trust score display
- **Action Detail screen**: Full Claude reasoning chain visible, approve/dismiss/edit with haptic feedback
- **Feedback loop**: Approve/dismiss actions update `action_feedback` table, recalculate `user_category_trust`, zones shift over time
- **ADHD Mode**: Detect task paralysis patterns, micro-step breakdown, focus timer, lo-fi playlist trigger
- **Caregiver Dashboard**: Separate tab, connect to care recipient, view routine/meds/health
- **Emotional Intelligence**: Typing pattern analysis, app-switch frequency, automatic stress intervention
- **Onboarding**: 3-screen flow: name, connect Gmail, set initial trust levels

### Phase 5: Voice + Wake Word + Viral Features

- **Voice interface**: Mic FAB activates `@react-native-voice/voice` (on-device STT), Claude reasons, `expo-speech` speaks the response
- **"Already" wake word**: `@picovoice/porcupine-react-native` with custom-trained "Already" model. Say "Already" and it listens. This is the Jarvis moment.
- **Ghost Mode**: Process urgent emails during sleep, draft replies in user's voice, queue for morning review (always yellow zone)
- **Negotiation Agent**: Detect price hikes in bank/email, research competitor offers, generate negotiation scripts
- **Anticipatory Commerce**: Predict stockouts from purchase history, auto-reorder with approval
- **Weekly Report Card**: "ALREADY handled 47 actions, saved 3.2 hours, $302" -- shareable branded image
- **Shareable Action Cards**: "ALREADY saved me $300 by negotiating my Comcast bill" -- social share

---

## 15. Business Model

| Tier | Price | Target | Features |
|------|-------|--------|----------|
| **Free** | $0 | Everyone | Demo mode, limited signal types, manual-only actions |
| **Pro** | TBD | Individual power users | All signal types, full autonomy zones, unlimited integrations, ADHD mode, Ghost mode, voice |
| **Family** | TBD | Households | Pro features + caregiver dashboard, partner sync, family calendar coordination |
| **Enterprise** | TBD | Organizations | Team coordination, compliance audit trail, custom integrations, SLA |

The plan field is stored in the `users` table: `CHECK (plan IN ('free','pro','family','enterprise'))`.

---

## 16. Go-to-Market

### Distribution Strategy

The distribution plan executes immediately after filming the demo video.

**TikTok**: 60-second screen recording of the demo cascade. Caption: "I built Jarvis for your phone." Use trending audio. The visual of 16 signals cascading with live thinking animations is inherently compelling content.

**Twitter/X**: Same video. The "I built this in 2 days" narrative resonates on X. Tag relevant accounts in the AI/tech space.

**Reddit**: Post to r/artificial, r/productivity, r/ADHD. The ADHD angle (signal #11, executive function support, task paralysis detection) is expected to resonate strongly on Reddit.

**Demo link**: Deploy the client-side demo as an Expo web build (`npx expo export:web`). Anyone can tap "See ALREADY Think" from their browser without installing anything. This link goes in every social media bio and post.

### Viral Mechanics

1. **Zero-friction demo**: No signup, no download, no server. Tap one button and watch.
2. **Screen-recordable**: The cascade animation is designed to look good in a phone screen recording.
3. **Shareable action cards** (Phase 5): Users share individual wins ("ALREADY saved me $300").
4. **Weekly report cards** (Phase 5): Branded summary images designed for social sharing.

---

## 17. Running Locally

### Prerequisites

- Node.js 18+
- npm 9+ (with workspaces support)
- Expo CLI (`npx expo`)
- iOS Simulator or Android Emulator (or Expo Go on a physical device)
- PostgreSQL 16+ (or Supabase account for hosted DB)

### Environment Variables

Create `server/.env`:

```env
PORT=3001
NODE_ENV=development

# Required for AI pipeline
ANTHROPIC_API_KEY=sk-ant-...

# Required for Gmail/Calendar integration
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:3001/api/auth/google/callback

# Optional (mock data used if missing)
OPENWEATHER_API_KEY=...
GOOGLE_MAPS_API_KEY=...

# Database (optional for Phase 1-2, required for full persistence)
DATABASE_URL=postgresql://...

# Auth
JWT_SECRET=your-secret-here
```

### Setup

```bash
# Clone the repository
cd /Users/nahom/already

# Install dependencies (npm workspaces will install all three packages)
npm install

# Run the database migration (if using PostgreSQL)
psql $DATABASE_URL < server/src/db/migrations/001_initial.sql
```

### Running the Server

```bash
cd server
npm run dev
```

The server starts at `http://localhost:3001` with WebSocket at `ws://localhost:3001/ws`.

### Running the App

```bash
cd app
npx expo start
```

Press `i` for iOS Simulator, `a` for Android Emulator, or scan the QR code with Expo Go.

### Demo Mode (No Server Required)

The app ships with a fully client-side demo. Launch the app and tap "See ALREADY Think" on the splash screen. All 16 signals cascade with animations. No server, no API keys, no database required.

### Demo Mode (With Server)

With the server running:

```bash
# Start mock signal generation (fires 5 signals through the real AI pipeline)
curl -X POST http://localhost:3001/api/signals/demo

# Stop mock signals
curl -X DELETE http://localhost:3001/api/signals/demo
```

### Connecting Gmail

1. Set up a Google Cloud project with Gmail and Calendar APIs enabled
2. Create OAuth 2.0 credentials (Web application type)
3. Add `http://localhost:3001/api/auth/google/callback` as an authorized redirect URI
4. Set the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `server/.env`
5. Start the server and visit `http://localhost:3001/api/auth/google` in a browser
6. Complete the OAuth flow
7. Gmail polling starts automatically (every 60 seconds)

### Sending a Test Signal

```bash
curl -X POST http://localhost:3001/api/signals \
  -H "Content-Type: application/json" \
  -d '{
    "sourceType": "email",
    "signalType": "email.received",
    "categoryId": "work",
    "payload": {
      "from": "Sarah Chen <sarah@company.com>",
      "subject": "Q2 Board Deck - 7 AM Meeting Tomorrow",
      "body": "Attached is the 42-page Q2 board deck. Please review."
    }
  }'
```

The signal processes through the AI pipeline. Results stream over WebSocket to any connected app.

### Checking Action History

```bash
# All actions
curl http://localhost:3001/api/actions

# Only yellow-zone actions awaiting review
curl "http://localhost:3001/api/actions?zone=yellow&status=awaiting_review"

# Approve an action
curl -X POST http://localhost:3001/api/actions/ACTION_UUID/approve
```

---

*ALREADY -- Life, handled.*
