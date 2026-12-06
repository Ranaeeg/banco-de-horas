/*
 * Cliente único do banco (SQLite via node:sqlite). Só a camada de repositórios usa este módulo.
 * Migrations: arquivos NNN_nome.sql em ./migrations, aplicados em ordem e registrados em schema_migrations.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
const MIGRATION_RE = /^(\d{3})_[\w-]+\.sql$/;
const BUSY_TIMEOUT_MS = 5000;

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA foreign_keys = ON; PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS};`);
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  return db;
}

/** Executa fn dentro de uma transação; desfaz tudo se fn lançar. Transações aninhadas reaproveitam a externa. */
export function transaction(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  let committed = false;
  try {
    const result = fn();
    db.exec('COMMIT');
    committed = true;
    return result;
  } finally {
    if (!committed) db.exec('ROLLBACK');
  }
}

export function listMigrations() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => MIGRATION_RE.test(f))
    .sort()
    .map((file) => ({ version: Number(MIGRATION_RE.exec(file)[1]), file }));
}

/** Aplica as migrations pendentes. Retorna as versões aplicadas nesta chamada. */
export function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);
  const applied = new Set(
    db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((r) => r.version),
  );
  const pending = listMigrations().filter((m) => !applied.has(m.version));
  pending.forEach(({ version, file }) => {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    transaction(db, () => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        version,
        file,
        new Date().toISOString(),
      );
    });
  });
  return pending.map((m) => m.version);
}
