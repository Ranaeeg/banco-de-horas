/*
 * Gera as capturas de tela do README (docs/img/) com dados fictícios: npm run capturas
 * Sobe a aplicação real com banco em memória e relógio fixo, preenche três semanas de ponto
 * e fotografa as telas no desktop e no celular.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';

process.env.TZ = 'America/Sao_Paulo';
const { createApp } = await import('../src/server/app.js');
const { fixedClock } = await import('../src/server/clock.js');
const { loadConfig } = await import('../src/server/config.js');
const { migrate, openDatabase } = await import('../src/server/db/database.js');
const { createLogger } = await import('../src/server/logger.js');

const OUT = path.resolve('docs/img');
const NOW = '2026-12-03T15:42:00-03:00'; // quinta-feira, jornada em andamento
const START = '2026-11-16';

const ADMIN = {
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  password: 'demo-ana-123',
  jobTitle: 'Coordenadora',
  department: 'Recursos Humanos',
  dailyMinutes: 480,
  startDate: START,
  initialBalanceMinutes: 0,
  workdays: [1, 2, 3, 4, 5],
  access: 'admin',
};
const WORKERS = [
  { name: 'Bruno Lima', email: 'bruno@exemplo.com', jobTitle: 'Analista de Sistemas', department: 'TI' },
  { name: 'Carla Mendes', email: 'carla@exemplo.com', jobTitle: 'Assistente Administrativa', department: 'Financeiro' },
  { name: 'Diego Rocha', email: 'diego@exemplo.com', jobTitle: 'Técnico de Suporte', department: 'TI' },
].map((u, i) => ({
  ...u,
  password: `demo-${i}-123456`,
  dailyMinutes: 480,
  startDate: START,
  initialBalanceMinutes: [90, -30, 0][i],
  workdays: [1, 2, 3, 4, 5],
  access: 'user',
}));

const ACTIVITIES = [
  'Reunião de alinhamento da equipe; revisão dos chamados abertos.',
  'Atualização do cadastro de fornecedores e conferência de notas.',
  'Treinamento interno sobre o novo fluxo de aprovações.',
  'Atendimento aos usuários e documentação dos procedimentos.',
  'Fechamento do relatório semanal e planejamento da próxima sprint.',
  'Migração das planilhas antigas para o sistema.',
];

// ---- servidor ----
const clock = fixedClock(NOW);
const config = loadConfig({ DB_PATH: ':memory:', BCRYPT_ROUNDS: '4', LOG_LEVEL: 'silent' });
const db = openDatabase(config.dbPath);
migrate(db);
const backupStatus = { ok: true, date: NOW.slice(0, 10) };
const { app } = createApp({ db, config, clock, backupStatus, logger: createLogger('silent') });
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const BASE = `http://127.0.0.1:${server.address().port}`;

// ---- dados (via API, como um navegador) ----
function client() {
  let cookie = '';
  return async (method, p, body) => {
    const res = await fetch(BASE + p, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${p}: ${res.status} ${JSON.stringify(data)}`);
    return data;
  };
}

const pad = (n) => String(n).padStart(2, '0');
const hm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const admin = client();
const anaUser = (await admin('POST', '/api/setup', ADMIN)).user;
const users = [];
for (const w of WORKERS) users.push((await admin('POST', '/api/users', w)).user);
await admin('POST', '/api/holidays', { date: '2026-11-20', name: 'Dia da Consciência Negra', scope: 'national' });
await admin('POST', '/api/holidays', { date: '2026-12-25', name: 'Natal', scope: 'national' });

// Jornadas variadas e determinísticas até ontem.
let seed = 7;
const rand = (n) => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed % n;
};
for (const [ui, user] of [...users, anaUser].entries()) {
  for (let d = new Date(`${START}T12:00:00`); iso(d) < '2026-12-03'; d.setDate(d.getDate() + 1)) {
    const day = iso(d);
    if ([0, 6].includes(d.getDay()) || day === '2026-11-20') continue;
    if (ui === 1 && day === '2026-12-01') continue; // Carla esqueceu: vira pedido de ajuste
    const inMin = 7 * 60 + 45 + rand(40);
    const brk = 12 * 60 + rand(20);
    const out = inMin + 60 + 480 + (rand(90) - 40) + (ui === 0 ? 25 : 0);
    await admin('PUT', `/api/users/${user.id}/entries/${day}`, {
      dayType: 'work',
      clockIn: hm(inMin),
      breakStart: hm(brk),
      breakEnd: hm(brk + 60),
      clockOut: hm(out),
      activities: ACTIVITIES[rand(ACTIVITIES.length)],
    });
  }
}

// Hoje: Bruno já voltou do almoço (jornada em andamento).
await admin('PUT', `/api/users/${users[0].id}/entries/2026-12-03`, {
  dayType: 'work',
  clockIn: '07:58',
  breakStart: '12:02',
  breakEnd: '13:01',
  activities: 'Implantação do módulo de relatórios; reunião com o financeiro às 14h.',
});

// Retorno ao trabalho: Diego voltou na quarta à noite e hoje está em um retorno em andamento.
const diegoEntry = (day, fields) =>
  admin('PUT', `/api/users/${users[2].id}/entries/${day}`, {
    dayType: 'work',
    clockIn: '07:50',
    breakStart: '12:00',
    breakEnd: '13:00',
    ...fields,
  });
await diegoEntry('2026-12-02', {
  clockOut: '17:00',
  returns: [{ start: '19:00', end: '21:00' }],
  activities: 'Retorno para restabelecer o servidor de arquivos.',
});
await diegoEntry('2026-12-03', { clockOut: '14:00', returns: [{ start: '15:00', end: null }] });

// Pedido de ajuste da Carla, pendente para a administradora.
const carla = client();
await carla('POST', '/api/auth/login', { email: WORKERS[1].email, password: WORKERS[1].password });
await carla('POST', '/api/adjustments', {
  date: '2026-12-01',
  dayType: 'work',
  clockIn: '08:00',
  breakStart: '12:00',
  breakEnd: '13:00',
  clockOut: '17:05',
  reason: 'Esqueci de registrar o ponto na terça; estive no escritório o dia todo.',
});

// ---- capturas ----
fs.mkdirSync(OUT, { recursive: true });
// --lang: campos nativos de data/hora no formato brasileiro.
const browser = await chromium.launch({ args: ['--lang=pt-BR'] });

async function shoot(contextOptions, login, shots) {
  const context = await browser.newContext({
    ...contextOptions,
    baseURL: BASE,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    colorScheme: 'light',
  });
  await context.clock.setFixedTime(new Date(NOW));
  const page = await context.newPage();
  if (login) {
    // O servidor vive no dia fictício: o cookie dele "venceria" para o navegador, que está na
    // data real. Reaproveita o valor como cookie de sessão, sem expiração.
    const res = await page.request.post('/api/auth/login', { data: login });
    if (!res.ok()) throw new Error(`login ${login.email}: ${res.status()}`);
    const [pair] = res.headers()['set-cookie'].split(';');
    const [name, ...value] = pair.split('=');
    await context.clearCookies();
    await context.addCookies([{ name, value: value.join('='), url: BASE }]);
  }
  for (const [file, route, prepare] of shots) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    if (prepare) await prepare(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, file), fullPage: !contextOptions.isMobile });
    process.stdout.write(`ok ${file}\n`);
  }
  await context.close();
}

const desktop = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const bruno = { email: WORKERS[0].email, password: WORKERS[0].password };
const ana = { email: ADMIN.email, password: ADMIN.password };
const diego = { email: WORKERS[2].email, password: WORKERS[2].password };

await shoot(desktop, null, [['login.png', '/']]);
await shoot(desktop, bruno, [
  ['inicio.png', '/#/dashboard'],
  ['ponto.png', '/#/ponto'],
]);
await shoot(desktop, ana, [
  [
    'relatorios.png',
    `/#/relatorios?user=${users[0].id}`,
    async (page) => {
      await page.locator('select[name="type"]').selectOption('weekly');
      const ref = page.locator('input[name="ref"]');
      await ref.fill('2026-11-26');
      await ref.dispatchEvent('change');
      await ref.blur();
      await page.waitForLoadState('networkidle');
    },
  ],
  ['ajustes.png', '/#/ajustes'],
  ['usuarios.png', '/#/usuarios'],
  ['feriados.png', '/#/feriados'],
]);
await shoot(desktop, diego, [
  ['retorno-inicio.png', '/#/dashboard'],
  ['retorno-ponto.png', '/#/ponto?date=2026-12-02', (page) => page.locator('.return-row').first().waitFor()],
]);
await shoot(desktop, ana, [['backup.png', '/#/dashboard']]);
await shoot({ ...devices['Pixel 7'] }, bruno, [['celular-inicio.png', '/#/dashboard']]);

await browser.close();
server.close();
db.close();
