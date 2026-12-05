-- Usuários, registros de ponto (um por usuário e dia) e sessões de login.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  -- Sal do hash SHA-256 da versão só-navegador; preenchido só para usuários importados ainda não migrados.
  legacy_salt TEXT,
  job_title TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  daily_minutes INTEGER NOT NULL CHECK (daily_minutes > 0 AND daily_minutes <= 1440),
  start_date TEXT NOT NULL,
  initial_balance_minutes INTEGER NOT NULL DEFAULT 0,
  access TEXT NOT NULL CHECK (access IN ('admin', 'user')),
  -- Dias da semana com jornada prevista, em JSON (0 = domingo ... 6 = sábado).
  workdays TEXT NOT NULL DEFAULT '[1,2,3,4,5]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE time_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  day_type TEXT NOT NULL CHECK (day_type IN ('work', 'off')),
  clock_in TEXT,
  break_start TEXT,
  break_end TEXT,
  clock_out TEXT,
  activities TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, date)
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_sessions_user ON sessions (user_id);
