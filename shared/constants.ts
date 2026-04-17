import { Signal, ZoneStyle } from './types';

export const ZONE_STYLES: Record<string, ZoneStyle> = {
  auto:   { color: '#30D158', bg: 'rgba(48,209,88,0.05)',   border: 'rgba(48,209,88,0.1)',  label: 'Done' },
  review: { color: '#FF9F0A', bg: 'rgba(255,159,10,0.05)',  border: 'rgba(255,159,10,0.1)', label: 'Approve' },
  info:   { color: '#06B6D4', bg: 'rgba(6,182,212,0.05)',   border: 'rgba(6,182,212,0.1)',  label: 'Insight' },
};

export const DEMO_SIGNALS: Signal[] = [
  // ── CLASSIC PROACTIVE ──
  { id: 1, delay: 0, icon: '📧', src: 'Gmail', sig: 'Email from Sarah Chen — Q2 Board Deck, 7 AM meeting', thinking: [
    'Cross-referencing Calendar → 7 AM confirmed',
    'Weather API → rain 6:30 AM, 52°F',
    'Maps → I-101 delays, El Camino saves 12 min',
    'Downloading 42-page deck → summarizing...',
  ], results: [
    { icon: '⏰', t: 'Alarm set 5:45 AM', z: 'auto' },
    { icon: '🌧', t: 'Umbrella reminder 6:00 AM', z: 'auto' },
    { icon: '🚗', t: 'Route → El Camino, saves 12 min', z: 'auto' },
    { icon: '📋', t: 'Deck → 5 key points ready for morning', z: 'auto' },
    { icon: '✉️', t: 'Draft reply prepared', z: 'review' },
  ]},

  // ── PREDICTION ENGINE ──
  { id: 2, delay: 7000, icon: '🔮', src: 'Prediction', sig: 'Health pattern anomaly detected', badge: 'PREDICTIVE', badgeColor: '#EC4899', thinking: [
    'Sleep dropped 22% this week (avg 5.4h vs 7.1h)',
    'Screen time shifted 2h later than baseline',
    'Typing speed down 15% (keyboard telemetry)',
    'Similar pattern preceded illness last October → 87% match',
  ], results: [
    { icon: '💊', t: 'Added Vitamin C + Zinc to grocery order', z: 'auto' },
    { icon: '📅', t: 'Cleared Thursday afternoon as buffer', z: 'auto' },
    { icon: '🛏️', t: 'Wind-down moved 1h earlier tonight', z: 'auto' },
    { icon: '⚠️', t: 'Heads up: you may be getting sick in ~48h', z: 'info' },
  ]},

  // ── SENSOR FUSION ──
  { id: 3, delay: 12000, icon: '📡', src: 'Sensors', sig: 'Context shift detected from phone hardware', badge: 'SENSOR FUSION', badgeColor: '#06B6D4', thinking: [
    'Accelerometer → stationary for 20 min (sitting)',
    'Ambient light → low (room is dark)',
    'AirPods connected → audio session active',
    'Phone face-down → not checking screen',
    'Pattern: winding down for bed',
  ], results: [
    { icon: '🌙', t: 'Night mode activated — blue light + DND', z: 'auto' },
    { icon: '🔋', t: 'Charging reminder — battery 31%', z: 'auto' },
    { icon: '📵', t: 'Non-urgent notifications held until morning', z: 'auto' },
  ]},

  // ── PARTNER SYNC ──
  { id: 4, delay: 16000, icon: '👫', src: 'Partner Sync', sig: "Emma's ALREADY detected she's stuck in traffic", badge: 'RELATIONSHIP OS', badgeColor: '#BF5AF2', thinking: [
    "Emma's ETA shifted +25 min (Maps data)",
    'You have dinner reservation at 8:00 PM at Nobu',
    'Calling restaurant API to check availability...',
    '8:30 PM slot available',
  ], results: [
    { icon: '🍽️', t: 'Dinner pushed to 8:30 PM — Nobu confirmed', z: 'auto' },
    { icon: '💬', t: "Texted Emma: 'No rush, moved dinner to 8:30'", z: 'auto' },
  ]},

  // ── NEGOTIATION AGENT ──
  { id: 5, delay: 20000, icon: '🤖', src: 'Negotiation', sig: 'Comcast bill increased $18/mo — from $89 to $107', badge: 'AGENT CALL', badgeColor: '#FF9F0A', thinking: [
    'Detected price hike in bank statement',
    'Your 12-month promo expired March 28',
    'Competitive rate: AT&T offering $79 for same speed',
    'Calling Comcast retention line...',
    'Navigating IVR → transferred to retention...',
    'Negotiating with agent... referencing competitor offer...',
  ], results: [
    { icon: '💰', t: 'Bill reduced $107 → $82/mo for 12 months', z: 'auto' },
    { icon: '💵', t: "You'll save $300 this year", z: 'info' },
  ]},

  // ── GHOST MODE ──
  { id: 6, delay: 25000, icon: '👻', src: 'Ghost Mode', sig: 'Urgent email from Tokyo at 2:47 AM (you were sleeping)', badge: 'DRAFT READY', badgeColor: '#8B5CF6', thinking: [
    'Email marked urgent from Takashi Yamamoto',
    "Subject: 'Need Q3 APAC numbers for board deck by 9 AM JST'",
    'Analyzing your previous email threads with Takashi...',
    'Found Q3 APAC data in your Google Drive',
    'Matching your writing style from last 50 emails...',
    'Draft prepared — NOT sending. Queued for your review.',
  ], results: [
    { icon: '✉️', t: 'Draft reply ready — written in your voice', z: 'review' },
    { icon: '📊', t: 'Q3 spreadsheet attached from Drive', z: 'review' },
    { icon: '☀️', t: 'Waiting for you to wake up and approve', z: 'info' },
  ]},

  // ── ASPIRATIONS ENGINE ──
  { id: 7, delay: 29000, icon: '🎯', src: 'Goals', sig: 'Gap detected: 25 min free before 11 AM tomorrow', badge: 'ASPIRATION', badgeColor: '#30D158', thinking: [
    "You said 'I want to learn Spanish' 3 months ago",
    "Duolingo streak: 0 days (hasn't been opened since Jan)",
    'Tomorrow: 25 min gap between 10:35-11:00 AM',
    'Your learning pattern: mornings, audio preferred',
  ], results: [
    { icon: '🇪🇸', t: 'Spanish lesson queued 10:35 AM (25 min, audio)', z: 'review' },
    { icon: '📈', t: 'Goal progress: 0/30 days this quarter', z: 'info' },
  ]},

  // ── ANTICIPATORY COMMERCE ──
  { id: 8, delay: 33000, icon: '🛒', src: 'Commerce', sig: 'Coffee beans — predicted stockout in 2 days', badge: 'AUTO-RESTOCK', badgeColor: '#FF9F0A', thinking: [
    'Purchase history: Ethiopian Yirgacheffe every 18 days',
    'Last order: March 28 (17 days ago)',
    'Checking price: $2.40 cheaper than last order on Amazon',
    'Your approval rate for coffee reorders: 100% (6/6)',
  ], results: [
    { icon: '☕', t: 'Yirgacheffe ordered — $2.40 saved vs last time', z: 'auto' },
    { icon: '📦', t: 'Arriving Thursday by 2 PM', z: 'auto' },
  ]},

  // ── CONTEXT-AWARE PRESENCE ──
  { id: 9, delay: 36500, icon: '📍', src: 'Presence', sig: 'Location: arrived at SFO Terminal 2', badge: 'CONTEXT', badgeColor: '#06B6D4', thinking: [
    'GPS → SFO airport detected',
    'Calendar → United flight UA 847 departing 6:15 PM',
    'Checking flight status...',
    'Pulling boarding pass...',
  ], results: [
    { icon: '🎫', t: 'Boarding pass ready — Gate F12, boarding 5:45 PM', z: 'auto' },
    { icon: '✈️', t: "Flight on time — arrive SFO 3h early (you're fine)", z: 'info' },
    { icon: '🌐', t: 'Destination weather: NYC, 68°F, clear', z: 'auto' },
  ]},

  // ── COLLECTIVE INTELLIGENCE ──
  { id: 10, delay: 40000, icon: '🌐', src: 'Hive Mind', sig: 'Insight from users with similar profiles', badge: 'PERSONAL INSIGHT', badgeColor: '#6366F1', thinking: [
    'Your pattern: alarm 75 min before meetings — works for you',
    "2.4M similar users: 93% use 80+ min (BUT you're not them)",
    'Your commute is consistent — your timing is fine',
    'Surfacing as optional insight, not changing anything',
  ], results: [
    { icon: '💡', t: 'FYI: most people add buffer for rainy commutes. Want to try?', z: 'review' },
    { icon: '✅', t: 'Your personal alarm timing kept — it works for you', z: 'info' },
  ]},

  // ── ADHD / EXECUTIVE FUNCTION ──
  { id: 11, delay: 44000, icon: '🧠', src: 'ADHD Mode', sig: "Task paralysis detected — you've opened the CIS module 4 times without editing", badge: 'EXECUTIVE FUNCTION', badgeColor: '#EC4899', thinking: [
    'File opened at 9:12, 9:38, 10:05, 10:41 — 0 edits each time',
    'Pattern matches task initiation difficulty',
    'Breaking task into micro-steps...',
    'Estimating 8 min for first sub-task only',
  ], results: [
    { icon: '🪜', t: 'Broken into 4 steps. Step 1: just open the NAV config file (2 min)', z: 'info' },
    { icon: '⏱️', t: 'Timer set: 8 min for step 1 only. That\'s it. Nothing else.', z: 'auto' },
    { icon: '🎵', t: 'Focus playlist started — lo-fi, no lyrics, 45 min', z: 'auto' },
  ]},

  // ── CAREGIVER DASHBOARD ──
  { id: 12, delay: 48000, icon: '🧓', src: 'Caregiver', sig: "Mom's routine check — Addis Ababa (you're connected as caregiver)", badge: 'FAMILY CARE', badgeColor: '#FF375F', thinking: [
    "Mom's phone: morning activity detected 7:15 AM ✓",
    'Medication reminder acknowledged 7:30 AM ✓',
    'Blood pressure logged: 128/82 (normal range) ✓',
    'No missed calls or unusual patterns',
  ], results: [
    { icon: '✅', t: "Mom's morning routine: all normal", z: 'info' },
    { icon: '💊', t: 'Meds taken on time — 14-day streak', z: 'info' },
    { icon: '📅', t: 'Her cardiologist appointment is Thursday — reminder sent to her', z: 'auto' },
  ]},

  // ── DOCUMENT VAULT ──
  { id: 13, delay: 52000, icon: '📄', src: 'Documents', sig: 'Auto-detected: new insurance card in email attachment', badge: 'VAULT', badgeColor: '#06B6D4', thinking: [
    "Email from Blue Cross: 'Your new insurance card is attached'",
    'Extracted PDF → parsed member ID, group number, dates',
    'Replacing expired card in vault (expired March 31)',
    'Cross-referencing with upcoming doctor visit April 22',
  ], results: [
    { icon: '🏥', t: 'Insurance card updated in vault — new ID: XWB-994812', z: 'auto' },
    { icon: '📋', t: 'Card linked to your April 22 appointment auto-check-in', z: 'auto' },
    { icon: '🗑️', t: 'Old card archived (still accessible if needed)', z: 'auto' },
  ]},

  // ── EMOTIONAL INTELLIGENCE ──
  { id: 14, delay: 55000, icon: '😤', src: 'Wellbeing', sig: 'Elevated stress signals detected across multiple inputs', badge: 'EMOTIONAL AI', badgeColor: '#FF6B6B', thinking: [
    'App switching frequency: +65% above your baseline',
    'Typing speed: erratic, 3 corrections per sentence (vs 0.5 avg)',
    '3 back-to-back meetings with no breaks',
    "Currently 11:42 PM — 1h past your usual wind-down",
  ], results: [
    { icon: '🫂', t: "Rough day? I've pushed non-urgent items to tomorrow", z: 'auto' },
    { icon: '🌙', t: 'Wind-down activated early. DND in 5 minutes', z: 'auto' },
    { icon: '🧘', t: '4-min breathing exercise ready if you want it', z: 'review' },
    { icon: '🔇', t: 'Going quiet — only emergency alerts until morning', z: 'auto' },
  ]},

  // ── HEALTHCARE LOOP ──
  { id: 15, delay: 59000, icon: '💊', src: 'Healthcare', sig: 'Prescription refill chain detected — action needed', badge: 'HEALTH LOOP', badgeColor: '#30D158', thinking: [
    'Metformin: 4 pills remaining (runs out Sunday)',
    'Pharmacy: CVS on El Camino — checking refill status...',
    'Refill approved by Dr. Patel — ready for pickup tomorrow',
    'Next endocrinologist visit: May 3 — lab work needed 1 week before',
  ], results: [
    { icon: '💊', t: 'CVS refill ready tomorrow — pickup reminder set for 2 PM', z: 'auto' },
    { icon: '🔬', t: 'Lab work needed by April 26 for May 3 appointment', z: 'review' },
    { icon: '📅', t: 'Suggesting lab appointment: Quest on 3rd St, April 23 at 8 AM', z: 'review' },
  ]},

  // ── LIFE TRANSITION ──
  { id: 16, delay: 63000, icon: '🔄', src: 'Life Change', sig: 'Possible move detected — apartment search + lease ending signals', badge: 'TRANSITION', badgeColor: '#BF5AF2', thinking: [
    'Zillow/Apartments.com browsing: 12 sessions this week',
    'Current lease ends June 30 (found in email from landlord)',
    "Google search: 'best neighborhoods in Austin'",
    'Pattern: major life transition incoming',
  ], results: [
    { icon: '📋', t: 'Moving checklist generated: 23 items across 8 categories', z: 'review' },
    { icon: '📅', t: 'Key dates flagged: 60-day notice April 30, lease end June 30', z: 'auto' },
    { icon: '💡', t: 'Tip: notify utility companies 2 weeks before move date', z: 'info' },
  ]},
];
