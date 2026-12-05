/* Acesso à tabela audit_log (somente inserção e leitura: o histórico não é alterado). */
const parse = (json) => (json ? JSON.parse(json) : null);

const toRecord = (row) => ({
  id: row.id,
  userId: row.user_id,
  date: row.entry_date,
  action: row.action,
  source: row.source,
  actorId: row.actor_id,
  actorName: row.actor_name,
  before: parse(row.before_json),
  after: parse(row.after_json),
  createdAt: row.created_at,
});

const COLUMNS = `id, user_id, entry_date, action, source, actor_id, actor_name, before_json, after_json, created_at`;

export function createAuditRepository(db) {
  const stmts = {
    insert: db.prepare(`INSERT INTO audit_log (user_id, entry_date, action, source, actor_id, actor_name,
      before_json, after_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    byEntry: db.prepare(`SELECT ${COLUMNS} FROM audit_log WHERE user_id = ? AND entry_date = ? ORDER BY id DESC`),
    recent: db.prepare(`SELECT ${COLUMNS} FROM audit_log ORDER BY id DESC LIMIT ?`),
    recentByUser: db.prepare(`SELECT ${COLUMNS} FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT ?`),
  };
  return Object.freeze({
    insert: (r) =>
      stmts.insert.run(
        r.userId,
        r.date,
        r.action,
        r.source,
        r.actorId,
        r.actorName,
        r.before ? JSON.stringify(r.before) : null,
        r.after ? JSON.stringify(r.after) : null,
        r.createdAt,
      ),
    listByEntry: (userId, date) => stmts.byEntry.all(userId, date).map(toRecord),
    listRecent: (limit, userId = null) =>
      (userId ? stmts.recentByUser.all(userId, limit) : stmts.recent.all(limit)).map(toRecord),
  });
}
