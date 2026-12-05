/* Acesso à tabela holidays. */
const toHoliday = (row) =>
  row && { id: row.id, date: row.date, name: row.name, scope: row.scope, createdAt: row.created_at };

export function createHolidayRepository(db) {
  const stmts = {
    list: db.prepare('SELECT id, date, name, scope, created_at FROM holidays ORDER BY date'),
    byId: db.prepare('SELECT id, date, name, scope, created_at FROM holidays WHERE id = ?'),
    insert: db.prepare('INSERT INTO holidays (id, date, name, scope, created_at) VALUES (?, ?, ?, ?, ?)'),
    remove: db.prepare('DELETE FROM holidays WHERE id = ?'),
  };
  return Object.freeze({
    list: () => stmts.list.all().map(toHoliday),
    findById: (id) => toHoliday(stmts.byId.get(id)) || null,
    insert: (h) => {
      stmts.insert.run(h.id, h.date, h.name, h.scope, h.createdAt);
      return h;
    },
    remove: (id) => stmts.remove.run(id).changes > 0,
  });
}
