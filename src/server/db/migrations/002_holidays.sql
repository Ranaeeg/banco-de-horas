-- Feriados (nacionais, estaduais, municipais): zeram a jornada prevista de todos os colaboradores no dia.
CREATE TABLE holidays (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('national', 'state', 'municipal')),
  created_at TEXT NOT NULL
);
