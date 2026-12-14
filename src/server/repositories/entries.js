/* Acesso à tabela time_entries (um registro por usuário e dia). */
const COLUMNS = `id, user_id, date, day_type, clock_in, break_start, break_end, clock_out, activities,
  created_at, updated_at, returns`;

const toEntry = (row) =>
  row && {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    dayType: row.day_type,
    clockIn: row.clock_in,
    breakStart: row.break_start,
    breakEnd: row.break_end,
    clockOut: row.clock_out,
    returns: JSON.parse(row.returns),
    activities: row.activities,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

const toParams = (e) => ({
  id: e.id,
  user_id: e.userId,
  date: e.date,
  day_type: e.dayType,
  clock_in: e.clockIn,
  break_start: e.breakStart,
  break_end: e.breakEnd,
  clock_out: e.clockOut,
  returns: JSON.stringify(e.returns),
  activities: e.activities,
  created_at: e.createdAt,
  updated_at: e.updatedAt,
});

export function createEntryRepository(db) {
  const stmts = {
    byUser: db.prepare(`SELECT ${COLUMNS} FROM time_entries WHERE user_id = ? ORDER BY date`),
    byUserBetween: db.prepare(
      `SELECT ${COLUMNS} FROM time_entries WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date`,
    ),
    all: db.prepare(`SELECT ${COLUMNS} FROM time_entries ORDER BY user_id, date`),
    find: db.prepare(`SELECT ${COLUMNS} FROM time_entries WHERE user_id = ? AND date = ?`),
    // Upsert pela chave natural (user_id, date): garante um único registro por usuário/dia.
    upsert: db.prepare(`INSERT INTO time_entries (${COLUMNS}) VALUES (:id, :user_id, :date, :day_type, :clock_in,
      :break_start, :break_end, :clock_out, :activities, :created_at, :updated_at, :returns)
      ON CONFLICT (user_id, date) DO UPDATE SET day_type = excluded.day_type, clock_in = excluded.clock_in,
      break_start = excluded.break_start, break_end = excluded.break_end, clock_out = excluded.clock_out,
      returns = excluded.returns, activities = excluded.activities, updated_at = excluded.updated_at`),
    remove: db.prepare('DELETE FROM time_entries WHERE user_id = ? AND date = ?'),
  };

  return Object.freeze({
    listByUser: (userId) => stmts.byUser.all(userId).map(toEntry),
    listByUserBetween: (userId, from, to) => stmts.byUserBetween.all(userId, from, to).map(toEntry),
    listAll: () => stmts.all.all().map(toEntry),
    find: (userId, date) => toEntry(stmts.find.get(userId, date)) || null,
    upsert: (entry) => {
      stmts.upsert.run(toParams(entry));
      return toEntry(stmts.find.get(entry.userId, entry.date));
    },
    remove: (userId, date) => stmts.remove.run(userId, date).changes > 0,
  });
}
