/* Sobe a aplicação real (Express + SQLite em memória) numa porta livre, com relógio controlado. */
import { createApp } from '../src/server/app.js';
import { fixedClock } from '../src/server/clock.js';
import { loadConfig } from '../src/server/config.js';
import { migrate, openDatabase } from '../src/server/db/database.js';
import { createLogger } from '../src/server/logger.js';

process.env.TZ = 'America/Sao_Paulo';

export const ADMIN = Object.freeze({
  name: 'Ana Administradora',
  email: 'ana@empresa.com',
  password: 'segredo-ana',
  jobTitle: 'Gerente',
  department: 'RH',
  dailyMinutes: 480,
  startDate: '2026-11-30',
  initialBalanceMinutes: 0,
  workdays: [1, 2, 3, 4, 5],
});

export const WORKER = Object.freeze({
  name: 'Bruno Colaborador',
  email: 'bruno@empresa.com',
  password: 'segredo-bruno',
  jobTitle: 'Analista',
  department: 'TI',
  dailyMinutes: 480,
  startDate: '2026-11-30',
  initialBalanceMinutes: 0,
  access: 'user',
  workdays: [1, 2, 3, 4, 5],
});

/** Cliente HTTP com "pote" de cookie, como um navegador. */
function createClient(base) {
  let cookie = '';
  async function request(method, path, { body, headers = {}, raw = false } = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0].endsWith('=') ? '' : setCookie.split(';')[0];
    if (raw) return res;
    const text = await res.text();
    const type = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: type.includes('json') && text ? JSON.parse(text) : text };
  }
  return {
    request,
    get: (p, o) => request('GET', p, o),
    post: (p, body, o) => request('POST', p, { ...o, body: body ?? {} }),
    put: (p, body, o) => request('PUT', p, { ...o, body }),
    del: (p, o) => request('DELETE', p, o),
    get cookie() {
      return cookie;
    },
  };
}

export async function startServer({ now = '2026-12-02T09:00:00-03:00', env = {}, backupStatus } = {}) {
  const clock = fixedClock(now);
  const config = loadConfig({ DB_PATH: ':memory:', BCRYPT_ROUNDS: '4', LOG_LEVEL: 'silent', ...env });
  const db = openDatabase(config.dbPath);
  migrate(db);
  const { app, services, repos } = createApp({ db, config, clock, backupStatus, logger: createLogger('silent') });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    clock,
    services,
    repos,
    client: () => createClient(base),
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

/** Servidor com administrador (via configuração inicial) e um colaborador, ambos já logados. */
export async function startWithUsers(options) {
  const ctx = await startServer(options);
  const admin = ctx.client();
  const setup = await admin.post('/api/setup', ADMIN);
  if (setup.status !== 201) throw new Error(`setup falhou: ${JSON.stringify(setup.body)}`);
  const created = await admin.post('/api/users', WORKER);
  if (created.status !== 201) throw new Error(`cadastro falhou: ${JSON.stringify(created.body)}`);
  const worker = ctx.client();
  await worker.post('/api/auth/login', { email: WORKER.email, password: WORKER.password });
  return { ...ctx, admin, worker, adminUser: setup.body.user, workerUser: created.body.user };
}
