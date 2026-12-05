/* Acesso à tabela adjustment_requests. */
const COLUMNS = `a.id, a.user_id, a.date, a.proposed_json, a.current_json, a.reason, a.status, a.reviewer_id,
  a.reviewer_name, a.review_note, a.created_at, a.reviewed_at, u.name AS user_name`;
const FROM = 'FROM adjustment_requests a JOIN users u ON u.id = a.user_id';

const toRequest = (row) =>
  row && {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    date: row.date,
    proposed: JSON.parse(row.proposed_json),
    current: row.current_json ? JSON.parse(row.current_json) : null,
    reason: row.reason,
    status: row.status,
    reviewerId: row.reviewer_id,
    reviewerName: row.reviewer_name,
    reviewNote: row.review_note,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  };

export function createAdjustmentRepository(db) {
  const stmts = {
    byId: db.prepare(`SELECT ${COLUMNS} ${FROM} WHERE a.id = ?`),
    pendingFor: db.prepare(`SELECT ${COLUMNS} ${FROM} WHERE a.user_id = ? AND a.date = ? AND a.status = 'pending'`),
    // Pendentes primeiro (mais antigas antes), depois as analisadas mais recentes.
    list: db.prepare(`SELECT ${COLUMNS} ${FROM}
      WHERE (:user_id IS NULL OR a.user_id = :user_id) AND (:status IS NULL OR a.status = :status)
      ORDER BY a.status = 'pending' DESC,
        CASE WHEN a.status = 'pending' THEN a.created_at END ASC,
        a.reviewed_at DESC
      LIMIT :limit`),
    countPending: db.prepare("SELECT COUNT(*) AS n FROM adjustment_requests WHERE status = 'pending'"),
    insert: db.prepare(`INSERT INTO adjustment_requests (id, user_id, date, proposed_json, current_json, reason,
      status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    review: db.prepare(`UPDATE adjustment_requests SET status = ?, reviewer_id = ?, reviewer_name = ?,
      review_note = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'`),
    remove: db.prepare("DELETE FROM adjustment_requests WHERE id = ? AND status = 'pending'"),
  };
  return Object.freeze({
    findById: (id) => toRequest(stmts.byId.get(id)) || null,
    findPending: (userId, date) => toRequest(stmts.pendingFor.get(userId, date)) || null,
    list: ({ userId = null, status = null, limit }) =>
      stmts.list.all({ user_id: userId, status, limit }).map(toRequest),
    countPending: () => stmts.countPending.get().n,
    insert: (r) => {
      stmts.insert.run(
        r.id,
        r.userId,
        r.date,
        JSON.stringify(r.proposed),
        r.current ? JSON.stringify(r.current) : null,
        r.reason,
        r.status,
        r.createdAt,
      );
      return r;
    },
    /** Só altera se ainda estiver pendente; devolve false se outro administrador analisou antes. */
    review: ({ id, status, reviewerId, reviewerName, note, reviewedAt }) =>
      stmts.review.run(status, reviewerId, reviewerName, note, reviewedAt, id).changes > 0,
    removePending: (id) => stmts.remove.run(id).changes > 0,
  });
}
