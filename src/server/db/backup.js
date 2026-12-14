/*
 * Backup automático do arquivo SQLite, feito na inicialização: no máximo uma cópia por dia, conferida
 * antes de valer, mantendo só as mais recentes. Não apaga nada que não tenha sido criado por ele.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { todayISO } from '../../../shared/time.js';

const AUTO_RE = /^auto_banco-de-horas_\d{4}-\d{2}-\d{2}\.db$/;

function copyVerified(dbPath, target) {
  const partial = `${target}.parcial`;
  fs.rmSync(partial, { force: true });
  const db = new DatabaseSync(dbPath);
  try {
    // VACUUM INTO gera uma cópia consistente, inclusive do que ainda está no WAL.
    db.prepare('VACUUM INTO ?').run(partial);
  } finally {
    db.close();
  }
  const copy = new DatabaseSync(partial, { readOnly: true });
  let check;
  try {
    check = copy.prepare('PRAGMA integrity_check').get().integrity_check;
  } finally {
    copy.close();
  }
  if (check !== 'ok') throw new Error(`cópia corrompida: ${check}`);
  fs.renameSync(partial, target);
}

function prune(dir, keep) {
  const copies = fs
    .readdirSync(dir)
    .filter((f) => AUTO_RE.test(f))
    .sort();
  copies.slice(0, -keep).forEach((f) => fs.rmSync(path.join(dir, f)));
}

/**
 * @returns null quando não há o que copiar; { ok: true, date } ou { ok: false, error }.
 * A falha não impede o sistema de abrir: quem chama registra no log e o administrador é avisado na tela.
 */
export function autoBackup({ dbPath, dir, keep, now = new Date() }) {
  if (dbPath === ':memory:' || !fs.existsSync(dbPath)) return null;
  const date = todayISO(now);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `auto_banco-de-horas_${date}.db`);
    if (!fs.existsSync(target)) copyVerified(dbPath, target);
    prune(dir, keep);
    return { ok: true, date };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
