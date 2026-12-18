CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS app_bootstrap (id boolean PRIMARY KEY DEFAULT true CHECK (id), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS accounts (
  id text PRIMARY KEY, username text NOT NULL, role text NOT NULL CHECK (role IN ('admin','teacher','parent','student')),
  password_hash text NOT NULL, active boolean NOT NULL DEFAULT true, is_super_admin boolean NOT NULL DEFAULT false,
  teacher_id text, course_id text, student_id text, session_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (role <> 'teacher' OR (teacher_id IS NOT NULL AND course_id IS NOT NULL)),
  CHECK (role NOT IN ('parent','student') OR student_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS accounts_username_ci ON accounts (lower(username));
CREATE TABLE IF NOT EXISTS auth_sessions (id text PRIMARY KEY, account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS auth_sessions_account ON auth_sessions (account_id);
CREATE TABLE IF NOT EXISTS account_requests (
  id text PRIMARY KEY, username text NOT NULL, requested text NOT NULL CHECK (requested IN ('teacher','parent','student')),
  status text NOT NULL CHECK (status IN ('pending','approved','rejected')), password_hash text,
  role text, teacher_id text, course_id text, student_id text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS account_requests_open_username ON account_requests (lower(username)) WHERE status IN ('pending','approved');
CREATE TABLE IF NOT EXISTS school_state (id boolean PRIMARY KEY DEFAULT true CHECK (id), version bigint NOT NULL DEFAULT 0, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS login_events (id text PRIMARY KEY, username text NOT NULL, role text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS login_events_page ON login_events (at DESC,id DESC);
CREATE TABLE IF NOT EXISTS login_attempts (ip text PRIMARY KEY, window_start timestamptz NOT NULL, count integer NOT NULL);
CREATE TABLE IF NOT EXISTS report_settings (id boolean PRIMARY KEY DEFAULT true CHECK (id), email text NOT NULL, send_time text NOT NULL, enabled boolean NOT NULL, saved_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS report_deliveries (day date PRIMARY KEY, payload jsonb NOT NULL, retry_after timestamptz, sent_at timestamptz);
