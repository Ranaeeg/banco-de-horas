-- Solicitações de ajuste: o colaborador propõe o registro corrigido; um administrador aprova ou rejeita.
CREATE TABLE adjustment_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  proposed_json TEXT NOT NULL,
  current_json TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  reviewer_name TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);

-- No máximo uma solicitação pendente por colaborador e dia.
CREATE UNIQUE INDEX idx_adjustment_pending ON adjustment_requests (user_id, date) WHERE status = 'pending';
CREATE INDEX idx_adjustment_status ON adjustment_requests (status, created_at);
