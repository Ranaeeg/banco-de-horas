-- Histórico de alterações dos registros de ponto: quem, quando, origem, valor anterior e novo.
-- Sem chave estrangeira de propósito: o histórico sobrevive à exclusão do registro e do usuário.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  source TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_audit_entry ON audit_log (user_id, entry_date);
CREATE INDEX idx_audit_created ON audit_log (created_at);
