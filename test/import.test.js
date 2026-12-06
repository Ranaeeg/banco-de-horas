/* Importação do backup .json da versão só-navegador (schemaVersion 1) e da versão atual (2). */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { C, MSG } from '../shared/constants.js';
import { ADMIN, startServer, startWithUsers } from './helpers.js';

const sha = (salt, password) => crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');

/** Backup no formato exato exportado por js/data/storage.js da versão anterior. */
function legacyBackup() {
  const user = (id, name, email, access, password) => ({
    id,
    name,
    email,
    jobTitle: 'Analista',
    department: '',
    dailyMinutes: 480,
    startDate: '2026-11-30',
    initialBalanceMinutes: 30,
    access,
    createdAt: '2026-11-30T12:00:00.000Z',
    salt: `sal-${id}`,
    passwordHash: sha(`sal-${id}`, password),
    updatedAt: '2026-11-30T12:00:00.000Z',
  });
  return {
    schemaVersion: 1,
    users: [
      user('a1', 'Carla Antiga', 'carla@empresa.com', 'admin', 'senha-carla'),
      user('u1', 'Davi Antigo', 'davi@empresa.com', 'user', 'senha-davi'),
    ],
    entries: [
      {
        id: 'e1',
        userId: 'u1',
        date: '2026-12-01',
        dayType: 'work',
        clockIn: '08:00',
        breakStart: '12:00',
        breakEnd: '13:00',
        clockOut: '17:00',
        activities: 'Migração',
        updatedAt: 'x',
      },
      {
        id: 'e2',
        userId: 'u1',
        date: '2026-12-02',
        dayType: 'off',
        clockIn: null,
        breakStart: null,
        breakEnd: null,
        clockOut: null,
        activities: '',
        updatedAt: 'x',
      },
      {
        id: 'e3',
        userId: 'a1',
        date: '2026-12-01',
        dayType: 'work',
        clockIn: '09:00',
        breakStart: null,
        breakEnd: null,
        clockOut: '18:00',
        activities: '',
        updatedAt: 'x',
      },
    ],
  };
}

describe('importação de backup', () => {
  let ctx;
  before(async () => {
    ctx = await startServer({ now: '2026-12-03T10:00:00-03:00' });
  });
  after(() => ctx.close());

  test('arquivo com formato desconhecido é recusado', async () => {
    await assert.rejects(ctx.services.backup.importData(null, { schemaVersion: 9, users: [], entries: [] }), (err) => {
      assert.deepEqual([err.status, err.errors], [400, [MSG.importInvalid]]);
      return true;
    });
  });

  test('importa usuários e registros do backup antigo preservando os dados', async () => {
    const summary = await ctx.services.backup.importData(null, legacyBackup());
    assert.deepEqual(summary, { usersCreated: 2, usersKept: 0, entries: 3, holidays: 0 });
    const davi = ctx.repos.users.findByEmail('davi@empresa.com');
    assert.deepEqual([davi.initialBalanceMinutes, davi.workdays], [30, [...C.DEFAULT_WORKDAYS]]);
    assert.equal(ctx.repos.entries.listByUser(davi.id).length, 2);
    const [audit] = ctx.repos.audit.listByEntry(davi.id, '2026-12-01');
    assert.deepEqual([audit.source, audit.actorId], [C.AUDIT_SOURCES.IMPORT, null]);
  });

  test('o hash SHA-256 antigo não fica guardado: vira bcrypt e o usuário entra com a mesma senha', async () => {
    const before = ctx.repos.users.findByEmail('davi@empresa.com');
    assert.match(before.passwordHash, /^\$2[aby]\$/);
    assert.notEqual(before.passwordHash, sha('sal-u1', 'senha-davi'));

    const c = ctx.client();
    const login = await c.post('/api/auth/login', { email: 'davi@empresa.com', password: 'senha-davi' });
    assert.equal(login.status, 200);
    const upgraded = ctx.repos.users.findByEmail('davi@empresa.com');
    assert.equal(upgraded.legacySalt, null);
    // Depois da conversão, a senha continua valendo (agora como bcrypt puro).
    assert.equal(
      (await ctx.client().post('/api/auth/login', { email: 'davi@empresa.com', password: 'senha-davi' })).status,
      200,
    );
    assert.equal(
      (await ctx.client().post('/api/auth/login', { email: 'davi@empresa.com', password: 'errada' })).status,
      401,
    );
  });

  test('importar de novo não duplica: usuários pelo e-mail são mantidos e registros do mesmo dia substituídos', async () => {
    const summary = await ctx.services.backup.importData(null, legacyBackup());
    assert.deepEqual([summary.usersCreated, summary.usersKept], [0, 2]);
    assert.equal(ctx.repos.users.count(), 2);
    assert.equal(ctx.repos.entries.listAll().length, 3);
  });

  test('registro inválido no backup aborta tudo e informa a data', async () => {
    const data = legacyBackup();
    data.users = data.users.map((u) => ({ ...u, email: `novo-${u.email}` }));
    data.entries.push({ ...data.entries[0], id: 'e9', date: '2026-11-30', clockOut: '07:00' });
    const usersBefore = ctx.repos.users.count();
    await assert.rejects(ctx.services.backup.importData(null, data), (err) => {
      assert.equal(err.status, 400);
      assert.match(err.errors[0], /^30\/11\/2026: /);
      return true;
    });
    assert.equal(ctx.repos.users.count(), usersBefore);
  });
});

describe('backup pela API (administrador)', () => {
  let ctx;
  before(async () => {
    ctx = await startWithUsers({ now: '2026-12-03T10:00:00-03:00' });
  });
  after(() => ctx.close());

  test('exporta no formato 2 e reimporta sem duplicar; colaborador não tem acesso', async () => {
    await ctx.admin.post('/api/holidays', { date: '2026-12-25', name: 'Natal', scope: 'national' });
    const exported = await ctx.admin.get('/api/backup');
    assert.equal(exported.status, 200);
    assert.equal(exported.body.schemaVersion, C.BACKUP_VERSION);
    assert.match(exported.headers.get('content-disposition'), /banco-de-horas-backup-/);
    assert.equal((await ctx.worker.get('/api/backup')).status, 403);
    assert.equal((await ctx.worker.post('/api/backup/import', exported.body)).status, 403);

    const res = await ctx.admin.post('/api/backup/import', exported.body);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.summary, { usersCreated: 0, usersKept: 2, entries: 0, holidays: 0 });
  });

  test('backup v2 restaurado em banco novo mantém as senhas bcrypt', async () => {
    const exported = (await ctx.admin.get('/api/backup')).body;
    const fresh = await startServer();
    await fresh.services.backup.importData(null, exported);
    const login = await fresh.client().post('/api/auth/login', { email: ADMIN.email, password: ADMIN.password });
    await fresh.close();
    assert.equal(login.status, 200);
  });
});

describe('comando npm run importar', () => {
  test('importa o arquivo para o banco indicado em DB_PATH e informa o resumo', async () => {
    const { execFileSync } = await import('node:child_process');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-import-'));
    const file = path.join(dir, 'backup.json');
    const dbPath = path.join(dir, 'teste.db');
    fs.writeFileSync(file, JSON.stringify(legacyBackup()));
    const env = { ...process.env, DB_PATH: dbPath, BCRYPT_ROUNDS: '4' };
    try {
      const out = execFileSync(process.execPath, ['src/cli/importar.js', file], { env, encoding: 'utf8' });
      assert.match(out, /2 usuário\(s\) criado\(s\), 0 já existente\(s\), 3 registro\(s\)/);
      assert.ok(fs.statSync(dbPath).size > 0);
      assert.throws(
        () =>
          execFileSync(process.execPath, ['src/cli/importar.js', path.join(dir, 'nao-existe.json')], {
            env,
            stdio: 'pipe',
          }),
        (err) => err.status === 1 && /Arquivo não encontrado/.test(err.stderr.toString()),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
