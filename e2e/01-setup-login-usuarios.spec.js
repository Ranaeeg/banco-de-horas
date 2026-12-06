import { expect, test } from '@playwright/test';
import { ADMIN, WORKER } from './helpers.js';

async function fillUserForm(page, user) {
  await page.getByLabel('Nome completo').fill(user.name);
  await page.getByLabel('E-mail (login)').fill(user.email);
  await page.getByLabel('Senha').fill(user.password);
  await page.getByLabel('Cargo / função').fill(user.jobTitle);
  await page.getByLabel('Departamento / equipe').fill(user.department);
  await page.getByLabel(/Início do banco de horas/).fill(user.startDate);
}

async function login(page, user, password = user.password) {
  await page.getByLabel('E-mail', { exact: true }).fill(user.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test('primeiro acesso cria o administrador e abre o painel', async ({ page }) => {
  await page.goto('/');
  const welcome = page.getByRole('heading', { name: 'Bem-vindo ao Banco de Horas' });
  const loginHeading = page.getByRole('heading', { name: 'Entrar', exact: true });
  await expect(welcome.or(loginHeading)).toBeVisible();
  test.skip(await loginHeading.isVisible(), 'O administrador já foi criado neste banco.');

  await fillUserForm(page, ADMIN);
  await page.getByRole('button', { name: 'Criar administrador e entrar' }).click();

  await expect(page).toHaveURL(/#\/dashboard$/);
  await expect(page.getByRole('heading', { name: /^Olá, / })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Usuários' })).toBeVisible();
});

test('login recusa senha errada, aceita a correta e permite sair', async ({ page }) => {
  await page.goto('/');
  const loginHeading = page.getByRole('heading', { name: 'Entrar', exact: true });
  await login(page, ADMIN, 'senha-incorreta');
  await expect(page.locator('#login-form').getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  await expect(loginHeading).toBeVisible();

  await login(page, ADMIN);
  const header = page.getByRole('banner');
  await expect(header).toBeVisible();
  await header.getByRole('button', { name: 'Sair' }).click();
  await expect(loginHeading).toBeVisible();
  await expect(header).toBeHidden();
});

test('login mostra o nome do usuário no cabeçalho', async ({ page }, testInfo) => {
  test.fixme(testInfo.project.name === 'celular', 'O CSS oculta #current-user em telas de até 760 px.');

  await page.goto('/');
  await login(page, ADMIN);
  await expect(page.getByRole('banner').getByText(ADMIN.name, { exact: true })).toBeVisible();
});

test('administrador cadastra colaborador, que entra sem o menu Usuários', async ({ page }, testInfo) => {
  const worker = { ...WORKER, email: `bruno-${testInfo.project.name}@empresa.com` };
  const navigation = page.getByRole('navigation', { name: 'Navegação principal' });
  const usersLink = navigation.getByRole('link', { name: 'Usuários', exact: true });

  await page.goto('/');
  await login(page, ADMIN);
  await usersLink.click();
  await page.getByRole('button', { name: 'Novo usuário' }).click();
  await fillUserForm(page, worker);
  await page.getByLabel('Perfil de acesso').selectOption({ label: 'Colaborador' });
  await page.getByRole('button', { name: 'Salvar' }).click();

  const row = page.getByRole('row').filter({ hasText: worker.email });
  await expect(row.getByText(worker.name, { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Sair' }).click();
  await login(page, worker);
  await expect(page.getByRole('heading', { name: 'Olá, Bruno', exact: true })).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Início', exact: true })).toBeVisible();
  await expect(usersLink).toHaveCount(0);
});
