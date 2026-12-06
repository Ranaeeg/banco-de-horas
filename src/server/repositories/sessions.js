/* Acesso à tabela sessions. Guarda apenas o hash do token; o token em si só existe no cookie. */
export function createSessionRepository(db) {
  const stmts = {
    insert: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    findValid: db.prepare(
      'SELECT token_hash, user_id, expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?',
    ),
    remove: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    removeByUserExcept: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?'),
    removeExpired: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
  };

  return Object.freeze({
    insert: ({ tokenHash, userId, createdAt, expiresAt }) => stmts.insert.run(tokenHash, userId, createdAt, expiresAt),
    findValid: (tokenHash, nowIso) => {
      const row = stmts.findValid.get(tokenHash, nowIso);
      return row ? { tokenHash: row.token_hash, userId: row.user_id, expiresAt: row.expires_at } : null;
    },
    remove: (tokenHash) => stmts.remove.run(tokenHash),
    removeByUserExcept: (userId, keepTokenHash) => stmts.removeByUserExcept.run(userId, keepTokenHash),
    removeExpired: (nowIso) => stmts.removeExpired.run(nowIso).changes,
  });
}
