-- ═══════════════════════════════════════════════════════════════
-- ALREADY — Complete Database Schema
-- Zero-Prompt Proactive AI Life Operating System
-- PostgreSQL 16+
-- ═══════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────
-- 1. USERS & AUTH
-- ───────────────────────────────────────────

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           TEXT UNIQUE NOT NULL,
    phone           TEXT,
    display_name    TEXT NOT NULL,
    timezone        TEXT NOT NULL DEFAULT 'America/Los_Angeles',
    locale          TEXT NOT NULL DEFAULT 'en-US',
    onboarding_done BOOLEAN DEFAULT FALSE,
    trust_score     NUMERIC(4,3) DEFAULT 0.500,  -- global trust 0.000-1.000
    plan            TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','family','enterprise')),
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE devices (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform        TEXT NOT NULL CHECK (platform IN ('ios','android','web','watch')),
    device_token    TEXT,          -- push notification token
    model           TEXT,          -- "iPhone 16 Pro", "Pixel 9"
    os_version      TEXT,
    app_version     TEXT,
    last_active_at  TIMESTAMPTZ DEFAULT now(),
    created_at      TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- 2. LIFE CATEGORIES & PREFERENCES
-- ───────────────────────────────────────────

CREATE TABLE categories (
    id              TEXT PRIMARY KEY,  -- 'morning', 'work', 'health', etc.
    name            TEXT NOT NULL,     -- 'Morning Routine'
    icon            TEXT NOT NULL,     -- emoji
    color           TEXT NOT NULL,     -- hex color
    display_order   INT NOT NULL,
    is_default      BOOLEAN DEFAULT TRUE
);

-- Seed all 16 categories
INSERT INTO categories (id, name, icon, color, display_order) VALUES
('morning',       'Morning Routine',       '🌅', 'FF9F0A', 1),
('work',          'Work & Productivity',   '💼', '5E5CE6', 2),
('health',        'Health & Wellness',     '❤️', 'FF375F', 3),
('finance',       'Finance & Money',       '💰', '30D158', 4),
('social',        'Social & Relationships','👥', 'BF5AF2', 5),
('home',          'Home & Life',           '🏠', '64D2FF', 6),
('travel',        'Travel & Transport',    '✈️', 'FF6B6B', 7),
('fitness',       'Fitness & Nutrition',   '🏋️', 'FF9F0A', 8),
('learning',      'Learning & Growth',     '📚', '5E5CE6', 9),
('family',        'Family & Kids',         '👨‍👩‍👧', 'FF375F', 10),
('shopping',      'Shopping & Deals',      '🛍️', '30D158', 11),
('entertainment', 'Entertainment',         '🎬', 'BF5AF2', 12),
('safety',        'Safety & Security',     '🛡️', 'FF6B6B', 13),
('legal',         'Legal & Admin',         '📋', '64D2FF', 14),
('vehicle',       'Vehicles',              '🚗', 'FF9F0A', 15),
('food',          'Food & Cooking',        '🍳', '30D158', 16),
('pets',          'Pets & Animals',        '🐾', 'FF9F0A', 17),
('mental',        'Mental Health',         '🧘', 'BF5AF2', 18),
('sustainability','Sustainability & Energy','🌱', '30D158', 19),
('career',        'Career & Growth',       '🎓', '5E5CE6', 20),
('adhd',          'ADHD / Executive Function','🧠', 'EC4899', 21),
('caregiver',     'Caregiver Dashboard',   '🧓', 'FF375F', 22),
('documents',     'Document Vault',        '📄', '06B6D4', 23),
('localization',  'Language & Culture',    '🌍', 'FF9F0A', 24),
('healthcare',    'Healthcare Loop',       '💊', '30D158', 25),
('transitions',   'Life Transitions',      '🔄', 'BF5AF2', 26),
('emotional',     'Emotional Intelligence','😤', 'FF6B6B', 27);

CREATE TABLE preference_rules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id     TEXT NOT NULL REFERENCES categories(id),
    label           TEXT NOT NULL,     -- 'Auto-set alarm from first calendar event'
    description     TEXT,
    default_zone    TEXT NOT NULL DEFAULT 'yellow' CHECK (default_zone IN ('green','yellow','red')),
    display_order   INT NOT NULL
);

CREATE TABLE user_preferences (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rule_id         UUID NOT NULL REFERENCES preference_rules(id),
    enabled         BOOLEAN DEFAULT TRUE,
    zone_override   TEXT CHECK (zone_override IN ('green','yellow','red')),  -- user can override default zone
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id, rule_id)
);

CREATE TABLE user_category_trust (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id     TEXT NOT NULL REFERENCES categories(id),
    trust_score     NUMERIC(4,3) DEFAULT 0.500,  -- 0.000-1.000
    total_actions   INT DEFAULT 0,
    approved_count  INT DEFAULT 0,
    dismissed_count INT DEFAULT 0,
    auto_count      INT DEFAULT 0,
    updated_at      TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (user_id, category_id)
);

-- ───────────────────────────────────────────
-- 3. DATA SOURCE INTEGRATIONS
-- ───────────────────────────────────────────

CREATE TABLE integrations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_type     TEXT NOT NULL,     -- 'gmail', 'google_calendar', 'apple_health', 'plaid', etc.
    status          TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected','disconnected','error','syncing')),
    oauth_token_enc TEXT,              -- encrypted OAuth token
    refresh_token_enc TEXT,            -- encrypted refresh token
    token_expires_at TIMESTAMPTZ,
    scopes          TEXT[],            -- ['read_email', 'read_calendar']
    last_sync_at    TIMESTAMPTZ,
    sync_cursor     TEXT,              -- pagination cursor for incremental sync
    error_message   TEXT,
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id, source_type)
);

-- ───────────────────────────────────────────
-- 4. SIGNALS (raw data ingested)
-- ───────────────────────────────────────────

CREATE TABLE signals (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_type     TEXT NOT NULL,     -- 'email', 'calendar', 'maps', 'weather', etc.
    signal_type     TEXT NOT NULL,     -- 'email.received', 'calendar.event_upcoming', 'weather.rain_forecast'
    category_id     TEXT REFERENCES categories(id),
    payload_enc     BYTEA,             -- encrypted signal payload (zero-knowledge)
    payload_hash    TEXT,              -- for deduplication
    entities        JSONB,             -- extracted entities: {people:[], dates:[], locations:[], amounts:[]}
    urgency_score   NUMERIC(3,1),      -- 0.0-10.0
    processed       BOOLEAN DEFAULT FALSE,
    processed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_signals_user_unprocessed ON signals(user_id, processed) WHERE processed = FALSE;
CREATE INDEX idx_signals_user_created ON signals(user_id, created_at DESC);
CREATE INDEX idx_signals_type ON signals(signal_type, created_at DESC);

-- ───────────────────────────────────────────
-- 5. ACTIONS (what ALREADY does)
-- ───────────────────────────────────────────

CREATE TABLE actions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id     TEXT NOT NULL REFERENCES categories(id),
    rule_id         UUID REFERENCES preference_rules(id),

    -- What triggered this
    trigger_signal_ids UUID[],         -- array of signal IDs that triggered this
    trigger_type    TEXT NOT NULL,      -- 'event_driven', 'scheduled', 'predictive'

    -- What it is
    action_type     TEXT NOT NULL,      -- 'set_alarm', 'draft_email', 'optimize_route', 'summarize_doc', etc.
    title           TEXT NOT NULL,      -- 'Set Alarm: 5:45 AM'
    subtitle        TEXT,              -- 'Based on 7 AM meeting with Sarah Chen'
    description     TEXT,              -- detailed description
    preview_content TEXT,              -- content to show user in review (email draft, summary, etc.)

    -- Scoring
    urgency_score   NUMERIC(3,1) NOT NULL,  -- 0.0-10.0
    impact_score    NUMERIC(3,1) NOT NULL,
    preference_score NUMERIC(3,1) NOT NULL,
    confidence_score NUMERIC(3,1) NOT NULL,
    final_score     NUMERIC(4,2) NOT NULL,  -- weighted composite

    -- Routing
    zone            TEXT NOT NULL CHECK (zone IN ('green','yellow','red')),
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending',          -- queued for execution or review
        'auto_completed',   -- green zone, done automatically
        'awaiting_review',  -- yellow zone, waiting for user
        'approved',         -- user approved
        'executed',         -- approved and executed
        'dismissed',        -- user dismissed
        'expired',          -- time-sensitive action that expired
        'failed'            -- execution failed
    )),

    -- Execution
    executed_at     TIMESTAMPTZ,
    execution_result JSONB,            -- result payload
    error_message   TEXT,

    -- Timing
    scheduled_for   TIMESTAMPTZ,       -- when to execute (for scheduled actions)
    expires_at      TIMESTAMPTZ,       -- action expires if not acted on
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_actions_user_status ON actions(user_id, status);
CREATE INDEX idx_actions_user_zone ON actions(user_id, zone, status);
CREATE INDEX idx_actions_user_created ON actions(user_id, created_at DESC);
CREATE INDEX idx_actions_scheduled ON actions(scheduled_for) WHERE status = 'pending';

-- ───────────────────────────────────────────
-- 6. LONG-TERM MEMORY (vector + structured)
-- ───────────────────────────────────────────

CREATE TABLE user_memory (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    memory_type     TEXT NOT NULL,      -- 'entity', 'pattern', 'preference', 'fact'
    category_id     TEXT REFERENCES categories(id),
    key             TEXT NOT NULL,      -- 'commute_time_avg', 'sleep_time_weekday', 'sarah_chen_relationship'
    value           JSONB NOT NULL,     -- structured data
    embedding_id    TEXT,               -- reference to vector DB (Pinecone) for semantic search
    confidence      NUMERIC(4,3) DEFAULT 0.500,
    source_count    INT DEFAULT 1,      -- how many signals contributed to this memory
    last_reinforced TIMESTAMPTZ DEFAULT now(),
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_memory_user_type ON user_memory(user_id, memory_type);
CREATE INDEX idx_memory_user_key ON user_memory(user_id, key);

-- ───────────────────────────────────────────
-- 7. BEHAVIORAL PATTERNS
-- ───────────────────────────────────────────

CREATE TABLE behavioral_patterns (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pattern_type    TEXT NOT NULL,      -- 'daily_routine', 'weekly_cycle', 'response_habit', 'spending_pattern'
    category_id     TEXT REFERENCES categories(id),
    pattern_data    JSONB NOT NULL,     -- {wake_time_avg: "6:15", wake_time_std: "0:22", ...}
    confidence      NUMERIC(4,3),
    sample_size     INT DEFAULT 0,
    last_computed   TIMESTAMPTZ DEFAULT now(),
    created_at      TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- 8. FEEDBACK LOOP
-- ───────────────────────────────────────────

CREATE TABLE action_feedback (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action_id       UUID NOT NULL REFERENCES actions(id) ON DELETE CASCADE,
    feedback_type   TEXT NOT NULL CHECK (feedback_type IN (
        'approved', 'dismissed', 'edited', 'overridden',
        'ignored_push', 'opened_widget', 'expanded_card',
        'snoozed', 'reported_wrong'
    )),
    edit_diff       JSONB,             -- if user edited draft, what changed
    response_time_ms INT,              -- time from notification to action
    created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_feedback_user ON action_feedback(user_id, created_at DESC);
CREATE INDEX idx_feedback_action ON action_feedback(action_id);

-- ───────────────────────────────────────────
-- 9. SCHEDULED JOBS
-- ───────────────────────────────────────────

CREATE TABLE scheduled_jobs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_type        TEXT NOT NULL,      -- 'morning_briefing', 'nightly_scan', 'weekly_digest', 'pattern_recompute'
    cron_expression TEXT NOT NULL,      -- '0 6 * * *' (6 AM daily)
    timezone        TEXT NOT NULL,
    last_run_at     TIMESTAMPTZ,
    next_run_at     TIMESTAMPTZ,
    enabled         BOOLEAN DEFAULT TRUE,
    config          JSONB,             -- job-specific configuration
    created_at      TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- 10. AUDIT TRAIL (full transparency)
-- ───────────────────────────────────────────

CREATE TABLE audit_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type      TEXT NOT NULL,      -- 'signal.ingested', 'action.created', 'action.auto_executed', etc.
    action_id       UUID REFERENCES actions(id),
    category_id     TEXT REFERENCES categories(id),
    details         JSONB,
    ip_address      INET,
    device_id       UUID REFERENCES devices(id),
    created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_audit_user ON audit_log(user_id, created_at DESC);

-- ───────────────────────────────────────────
-- 11. NOTIFICATIONS
-- ───────────────────────────────────────────

CREATE TABLE notifications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action_id       UUID REFERENCES actions(id),
    channel         TEXT NOT NULL CHECK (channel IN ('push','widget','in_app','watch','email_digest')),
    title           TEXT NOT NULL,
    body            TEXT,
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','delivered','opened','dismissed')),
    sent_at         TIMESTAMPTZ,
    opened_at       TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- 12. WIDGET STATE
-- ───────────────────────────────────────────

CREATE TABLE widget_state (
    user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    device_id       UUID REFERENCES devices(id),
    widget_type     TEXT NOT NULL DEFAULT 'standard' CHECK (widget_type IN ('small','medium','large','standard')),
    cards           JSONB NOT NULL DEFAULT '[]',    -- ordered array of widget card data
    last_updated    TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- HELPER FUNCTIONS
-- ───────────────────────────────────────────

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_modtime BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_modified_column();
CREATE TRIGGER update_prefs_modtime BEFORE UPDATE ON user_preferences FOR EACH ROW EXECUTE FUNCTION update_modified_column();
CREATE TRIGGER update_actions_modtime BEFORE UPDATE ON actions FOR EACH ROW EXECUTE FUNCTION update_modified_column();
CREATE TRIGGER update_memory_modtime BEFORE UPDATE ON user_memory FOR EACH ROW EXECUTE FUNCTION update_modified_column();
CREATE TRIGGER update_integrations_modtime BEFORE UPDATE ON integrations FOR EACH ROW EXECUTE FUNCTION update_modified_column();

-- ───────────────────────────────────────────
-- 13. DOCUMENT VAULT
-- ───────────────────────────────────────────

CREATE TABLE document_vault (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doc_type        TEXT NOT NULL,      -- 'insurance_card', 'drivers_license', 'lease', 'tax_form', 'warranty', 'passport', 'prescription', 'contract'
    title           TEXT NOT NULL,
    issuer          TEXT,               -- 'Blue Cross', 'California DMV', etc.
    doc_data_enc    BYTEA,             -- encrypted document content
    extracted_fields JSONB,            -- parsed fields: {member_id, group_number, expiry_date, etc.}
    source_email_id TEXT,              -- email where doc was found
    expires_at      DATE,
    reminder_days   INT DEFAULT 30,    -- days before expiry to remind
    tags            TEXT[],
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_vault_user_type ON document_vault(user_id, doc_type);
CREATE INDEX idx_vault_expiry ON document_vault(expires_at) WHERE expires_at IS NOT NULL;

-- ───────────────────────────────────────────
-- 14. CAREGIVER CONNECTIONS
-- ───────────────────────────────────────────

CREATE TABLE caregiver_links (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    caregiver_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    care_recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    relationship    TEXT NOT NULL,      -- 'parent', 'grandparent', 'spouse', 'child'
    permissions     TEXT[] NOT NULL,    -- ['view_routine', 'view_meds', 'view_location', 'emergency_alerts']
    active          BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMPTZ DEFAULT now(),
    UNIQUE(caregiver_id, care_recipient_id)
);

CREATE TABLE caregiver_checkins (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    link_id         UUID NOT NULL REFERENCES caregiver_links(id) ON DELETE CASCADE,
    checkin_type    TEXT NOT NULL,      -- 'routine_normal', 'med_taken', 'med_missed', 'activity_low', 'fall_detected', 'no_activity'
    details         JSONB,
    created_at      TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- 15. HEALTHCARE TRACKING
-- ───────────────────────────────────────────

CREATE TABLE prescriptions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    medication_name TEXT NOT NULL,
    dosage          TEXT,
    frequency       TEXT,              -- 'daily', 'twice_daily', 'weekly'
    prescriber      TEXT,
    pharmacy_name   TEXT,
    pharmacy_phone  TEXT,
    pills_remaining INT,
    refills_remaining INT,
    next_refill_date DATE,
    next_appointment DATE,
    lab_work_needed BOOLEAN DEFAULT FALSE,
    lab_work_due    DATE,
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- 16. ADHD / EXECUTIVE FUNCTION SUPPORT
-- ───────────────────────────────────────────

CREATE TABLE adhd_patterns (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pattern_type    TEXT NOT NULL,      -- 'task_paralysis', 'hyperfocus', 'time_blindness', 'decision_paralysis', 'initiation_failure'
    detected_at     TIMESTAMPTZ DEFAULT now(),
    context         JSONB,             -- {file_opened_times: 4, edits: 0, duration: "1h 29m"}
    intervention    TEXT,              -- what ALREADY did about it
    outcome         TEXT               -- 'task_completed', 'task_deferred', 'user_dismissed'
);

-- ───────────────────────────────────────────
-- 17. EMOTIONAL STATE TRACKING
-- ───────────────────────────────────────────

CREATE TABLE emotional_state (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    state           TEXT NOT NULL,      -- 'calm', 'focused', 'stressed', 'anxious', 'frustrated', 'energized', 'fatigued'
    confidence      NUMERIC(4,3),
    signals         JSONB,             -- {app_switching: "+65%", typing_errors: "+200%", screen_time: "late"}
    intervention    TEXT,              -- what ALREADY did
    created_at      TIMESTAMPTZ DEFAULT now()
);

-- ───────────────────────────────────────────
-- 18. LIFE TRANSITIONS
-- ───────────────────────────────────────────

CREATE TABLE life_transitions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transition_type TEXT NOT NULL,      -- 'moving', 'new_job', 'new_baby', 'divorce', 'retirement', 'college', 'marriage'
    detected_at     TIMESTAMPTZ DEFAULT now(),
    confidence      NUMERIC(4,3),
    signals         JSONB,             -- what triggered detection
    checklist       JSONB,             -- generated checklist items
    status          TEXT DEFAULT 'detected' CHECK (status IN ('detected','confirmed','in_progress','completed','dismissed')),
    target_date     DATE,
    updated_at      TIMESTAMPTZ DEFAULT now()
);
