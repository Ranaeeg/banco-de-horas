/* Apoio comum aos cenários E2E: dados fixos e sessão de administrador via API. */
import { expect } from '@playwright/test';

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
  access: 'admin',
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

/**
 * Garante que o administrador existe e deixa a página autenticada como ele,
 * qualquer que seja a ordem dos arquivos (o banco é compartilhado na execução).
 * O cookie de sessão fica no contexto do navegador (page.request o compartilha).
 */
export async function signInAsAdmin(page) {
  const status = await (await page.request.get('/api/setup')).json();
  const res = status.needsSetup
    ? await page.request.post('/api/setup', { data: ADMIN })
    : await page.request.post('/api/auth/login', { data: { email: ADMIN.email, password: ADMIN.password } });
  expect(res.ok(), `admin: ${res.status()} ${await res.text()}`).toBeTruthy();
  await page.goto('/#/dashboard');
  await expect(page.locator('#app-header')).toBeVisible();
}

/** Cria (se ainda não existir) um usuário comum via API, com a página já logada como admin. */
export async function ensureUser(page, user = WORKER) {
  const list = await (await page.request.get('/api/users')).json();
  if (list.users.some((u) => u.email === user.email)) return;
  const res = await page.request.post('/api/users', { data: user });
  expect(res.ok(), `usuário: ${res.status()} ${await res.text()}`).toBeTruthy();
}
