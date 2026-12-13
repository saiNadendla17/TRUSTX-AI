-- TRUSTX AI — PostgreSQL Production Migration Schema
-- Mirrors the SQLite prototype schema with PostgreSQL types and indexes.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN ('family_user', 'bank_analyst', 'bank_admin')),
  organization VARCHAR(180) NOT NULL,
  phone_verified_number VARCHAR(40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS family_members (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  relationship VARCHAR(80) NOT NULL,
  trusted_phone VARCHAR(40) NOT NULL,
  verification_codeword VARCHAR(120) NOT NULL,
  avatar_url TEXT,
  voice_profile_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS detection_cases (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_type VARCHAR(16) NOT NULL CHECK (module_type IN ('family', 'bank')),
  case_code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  subject_name VARCHAR(150) NOT NULL,
  subject_role VARCHAR(120) NOT NULL,
  subject_avatar_url TEXT,
  channel_source VARCHAR(120) NOT NULL,
  media_type VARCHAR(32) NOT NULL CHECK (media_type IN ('audio', 'video', 'audiovisual', 'live_stream')),
  is_demo_reference BOOLEAN NOT NULL DEFAULT FALSE,
  analysis_engine VARCHAR(120) NOT NULL,
  overall_risk_score INTEGER NOT NULL CHECK (overall_risk_score BETWEEN 0 AND 100),
  risk_category VARCHAR(16) NOT NULL CHECK (risk_category IN ('Low', 'Medium', 'High')),
  voice_score INTEGER NOT NULL,
  voice_prediction VARCHAR(150) NOT NULL,
  voice_confidence INTEGER NOT NULL,
  voice_indicators_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  video_score INTEGER,
  video_prediction VARCHAR(150),
  video_confidence INTEGER,
  video_indicators_json JSONB,
  av_sync_score INTEGER NOT NULL,
  av_sync_status VARCHAR(80) NOT NULL,
  av_sync_indicators_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  explanation_summary TEXT NOT NULL,
  recommended_actions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  signal_telemetry_json JSONB,
  case_status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (case_status IN ('Pending', 'Under Review', 'Resolved')),
  analyst_notes TEXT NOT NULL DEFAULT '',
  consent_recorded BOOLEAN NOT NULL DEFAULT TRUE,
  store_media_flag BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alerts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  case_id INTEGER NOT NULL REFERENCES detection_cases(id) ON DELETE CASCADE,
  module_type VARCHAR(16) NOT NULL CHECK (module_type IN ('family', 'bank')),
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('Low', 'Medium', 'High')),
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cases_module_status ON detection_cases(module_type, case_status);
CREATE INDEX IF NOT EXISTS idx_cases_user_created ON detection_cases(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_module_ack ON alerts(module_type, acknowledged);
