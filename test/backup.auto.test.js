/* Backup automático na inicialização: uma cópia por dia, rotação, falha visível ao administrador. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, test } from 'node:test';
import { autoBackup } from '../src/server/db/backup.js';
import { startWithUsers } from './helpers.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-backup-'));

const dbPath = path.join(root, 'banco.db');
const source = new DatabaseSync(dbPath);
source.exec("PRAGMA journal_mode = WAL; CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('dado');");
after(() => {
  source.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const at = (date) => new Date(`${date}T09:00:00`);
const files = (dir) => fs.readdirSync(dir).sort();

describe('backup automático', () => {
  test('cria uma cópia íntegra por dia, incluindo o que ainda está no WAL', () => {
    const dir = path.join(root, 'a');
    const first = autoBackup({ dbPath, dir, keep: 30, now: at('2026-12-14') });
    assert.deepEqual(first, { ok: true, date: '2026-12-14' });
    const copy = new DatabaseSync(path.join(dir, 'auto_banco-de-horas_2026-12-14.db'), { readOnly: true });
    assert.equal(copy.prepare('SELECT v FROM t').get().v, 'dado');
    copy.close();
    autoBackup({ dbPath, dir, keep: 30, now: at('2026-12-14') });
    assert.deepEqual(files(dir), ['auto_banco-de-horas_2026-12-14.db']);
  });

  test('guarda só as últimas N cópias automáticas e não toca em outros arquivos', () => {
    const dir = path.join(root, 'b');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'banco-de-horas_2026-01-01-10-00-00.db'), 'manual');
    for (const day of ['2026-12-10', '2026-12-11', '2026-12-12']) autoBackup({ dbPath, dir, keep: 2, now: at(day) });
    assert.deepEqual(files(dir), [
      'auto_banco-de-horas_2026-12-11.db',
      'auto_banco-de-horas_2026-12-12.db',
      'banco-de-horas_2026-01-01-10-00-00.db',
    ]);
  });

  test('não faz nada sem banco e informa a falha sem derrubar o sistema', () => {
    assert.equal(autoBackup({ dbPath: ':memory:', dir: root, keep: 2, now: at('2026-12-14') }), null);
    assert.equal(autoBackup({ dbPath: path.join(root, 'nao.db'), dir: root, keep: 2, now: at('2026-12-14') }), null);
    const blocked = path.join(root, 'arquivo');
    fs.writeFileSync(blocked, 'x');
    const failed = autoBackup({ dbPath, dir: blocked, keep: 2, now: at('2026-12-14') });
    assert.equal(failed.ok, false);
    assert.ok(failed.error);
  });

  test('o Início mostra o estado do backup só ao administrador, sem expor caminhos', async () => {
    const ctx = await startWithUsers({ backupStatus: { ok: false, error: 'EACCES C:\\segredo' } });
    assert.deepEqual((await ctx.admin.get('/api/dashboard')).body.backup, { ok: false, date: null });
    assert.equal((await ctx.worker.get('/api/dashboard')).body.backup, null);
    await ctx.close();
  });
});
