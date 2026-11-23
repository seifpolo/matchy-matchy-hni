-- MATCHY MATCHY initial schema
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE admins (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- Shape library ----------
CREATE TABLE shapes (
  id         text PRIMARY KEY CHECK (id ~ '^[a-z0-9_]+$'),
  name       text NOT NULL CHECK (length(trim(name)) > 0),
  icon       text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE shape_pairs (
  id          text PRIMARY KEY,
  category    text NOT NULL,
  shape_a_id  text NOT NULL REFERENCES shapes(id),
  shape_b_id  text NOT NULL REFERENCES shapes(id),
  enabled     boolean NOT NULL DEFAULT true,
  is_builtin  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (shape_a_id <> shape_b_id)
);
CREATE INDEX shape_pairs_category_idx ON shape_pairs(category) WHERE enabled;

-- One row per shape: the PRIMARY KEY on shape_id makes it impossible for a shape identity
-- to belong to two different pairs (one-to-one rule enforced by the database itself).
CREATE TABLE shape_pair_members (
  shape_id text PRIMARY KEY REFERENCES shapes(id),
  pair_id  text NOT NULL REFERENCES shape_pairs(id) ON DELETE CASCADE,
  side     char(1) NOT NULL CHECK (side IN ('A','B')),
  UNIQUE (pair_id, side)
);

-- ---------- Game sessions ----------
CREATE TABLE game_sessions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id           uuid REFERENCES admins(id) ON DELETE SET NULL,
  event_name         text NOT NULL,
  join_code          text NOT NULL UNIQUE,
  duration_ms        integer NOT NULL CHECK (duration_ms BETWEEN 30000 AND 14400000),
  status             text NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby','running','paused','finished')),
  started_at         timestamptz,
  ends_at            timestamptz,          -- absolute end time while running
  paused_at          timestamptz,
  paused_remaining_ms integer,             -- remaining time while paused
  total_paused_ms    bigint NOT NULL DEFAULT 0,
  finished_at        timestamptz,
  finish_reason      text,
  settings           jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_matches      integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX game_sessions_status_idx ON game_sessions(status);

CREATE TABLE participants (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id       uuid NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  display_name     text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 40),
  code             text NOT NULL,
  token_hash       text NOT NULL UNIQUE,
  join_nonce_hash  text NOT NULL,
  score            integer NOT NULL DEFAULT 0 CHECK (score >= 0),
  matches_count    integer NOT NULL DEFAULT 0,
  last_score_at    timestamptz,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
  connected        boolean NOT NULL DEFAULT false,
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  joined_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
  final_rank       integer,
  UNIQUE (session_id, code),              -- codes are never reused within a session (removed rows stay)
  UNIQUE (session_id, join_nonce_hash)    -- repeated "LET'S PLAY" taps resolve to one registration
);
CREATE INDEX participants_session_idx ON participants(session_id, status);

CREATE TABLE shape_assignments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id     uuid NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  shape_id       text NOT NULL REFERENCES shapes(id),
  pair_id        text NOT NULL REFERENCES shape_pairs(id),
  side           char(1) NOT NULL CHECK (side IN ('A','B')),
  version        integer NOT NULL,
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','released')),
  reason         text NOT NULL DEFAULT 'start',
  assigned_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at   timestamptz,
  UNIQUE (participant_id, version)
);
-- A participant holds at most ONE active assignment.
CREATE UNIQUE INDEX shape_assignments_one_active ON shape_assignments(participant_id) WHERE status = 'active';
CREATE INDEX shape_assignments_session_active ON shape_assignments(session_id) WHERE status = 'active';

CREATE TABLE match_records (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id        uuid NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  participant_a_id  uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  participant_b_id  uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  assignment_a_id   uuid NOT NULL UNIQUE REFERENCES shape_assignments(id) ON DELETE CASCADE,
  assignment_b_id   uuid NOT NULL UNIQUE REFERENCES shape_assignments(id) ON DELETE CASCADE,
  pair_id           text NOT NULL REFERENCES shape_pairs(id),
  submitted_by      uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  points_awarded    integer NOT NULL DEFAULT 1,
  created_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (participant_a_id <> participant_b_id),
  CHECK (assignment_a_id <> assignment_b_id)
);
CREATE INDEX match_records_session_idx ON match_records(session_id, created_at DESC);

-- Every assignment can be consumed by at most ONE successful match, whichever column it sits in.
CREATE TABLE assignment_usage (
  assignment_id uuid PRIMARY KEY REFERENCES shape_assignments(id) ON DELETE CASCADE,
  match_id      uuid NOT NULL REFERENCES match_records(id) ON DELETE CASCADE
);

-- Idempotency: the same request id from the same participant always returns the same result.
CREATE TABLE match_attempts (
  id             bigserial PRIMARY KEY,
  session_id     uuid NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  request_id     text NOT NULL,
  result         jsonb NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (participant_id, request_id)
);

CREATE TABLE activity_log (
  id          bigserial PRIMARY KEY,
  session_id  uuid NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  event_type  text NOT NULL,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX activity_log_session_idx ON activity_log(session_id, id DESC);
