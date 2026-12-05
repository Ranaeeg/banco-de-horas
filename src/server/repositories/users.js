/* Acesso à tabela users. Converte linhas (snake_case) em objetos de domínio (camelCase). */
const COLUMNS = `id, name, email, password_hash, legacy_salt, job_title, department, daily_minutes, start_date,
  initial_balance_minutes, access, workdays, created_at, updated_at`;

const toUser = (row) =>
  row && {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    legacySalt: row.legacy_salt,
    jobTitle: row.job_title,
    department: row.department,
    dailyMinutes: row.daily_minutes,
    startDate: row.start_date,
    initialBalanceMinutes: row.initial_balance_minutes,
    access: row.access,
    workdays: JSON.parse(row.workdays),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

const toParams = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  password_hash: u.passwordHash,
  legacy_salt: u.legacySalt ?? null,
  job_title: u.jobTitle,
  department: u.department,
  daily_minutes: u.dailyMinutes,
  start_date: u.startDate,
  initial_balance_minutes: u.initialBalanceMinutes,
  access: u.access,
  workdays: JSON.stringify([...u.workdays].sort((a, b) => a - b)),
  created_at: u.createdAt,
  updated_at: u.updatedAt,
});

export function createUserRepository(db) {
  const stmts = {
    list: db.prepare(`SELECT ${COLUMNS} FROM users ORDER BY name COLLATE NOCASE`),
    byId: db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`),
    byEmail: db.prepare(`SELECT ${COLUMNS} FROM users WHERE email = ? COLLATE NOCASE`),
    count: db.prepare('SELECT COUNT(*) AS n FROM users'),
    insert: db.prepare(`INSERT INTO users (${COLUMNS}) VALUES (:id, :name, :email, :password_hash, :legacy_salt,
      :job_title, :department, :daily_minutes, :start_date, :initial_balance_minutes, :access, :workdays,
      :created_at, :updated_at)`),
    update: db.prepare(`UPDATE users SET name = :name, email = :email, password_hash = :password_hash,
      legacy_salt = :legacy_salt, job_title = :job_title, department = :department, daily_minutes = :daily_minutes,
      start_date = :start_date, initial_balance_minutes = :initial_balance_minutes, access = :access,
      workdays = :workdays, created_at = :created_at, updated_at = :updated_at WHERE id = :id`),
    remove: db.prepare('DELETE FROM users WHERE id = ?'),
  };

  return Object.freeze({
    list: () => stmts.list.all().map(toUser),
    findById: (id) => toUser(stmts.byId.get(id)) || null,
    findByEmail: (email) => toUser(stmts.byEmail.get(email.trim())) || null,
    count: () => stmts.count.get().n,
    insert: (user) => {
      stmts.insert.run(toParams(user));
      return user;
    },
    update: (user) => {
      stmts.update.run(toParams(user));
      return user;
    },
    remove: (id) => stmts.remove.run(id).changes > 0,
  });
}
