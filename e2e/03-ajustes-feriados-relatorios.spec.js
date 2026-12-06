import { stat } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { ADMIN, WORKER, ensureUser, signInAsAdmin } from './helpers.js';

const HOLIDAY_DATES = { desktop: '2027-02-17', celular: '2027-02-18' };

async function switchUser(page, user) {
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByLabel('E-mail').fill(user.email);
  await page.getByLabel('Senha', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('banner').locator('#current-user')).toHaveText(user.name);
}

test('admin cadastra um feriado e confere a listagem', async ({ page }, testInfo) => {
  await signInAsAdmin(page);
  const project = testInfo.project.name;
  const holidayName = `Feriado municipal E2E ${project}`;

  await page.getByRole('link', { name: 'Feriados' }).click();
  await expect(page.getByRole('heading', { name: 'Feriados', exact: true })).toBeVisible();
  await page.getByLabel('Data', { exact: true }).fill(HOLIDAY_DATES[project]);
  await page.getByLabel('Abrangência').selectOption({ label: 'Municipal' });

  const register = page.getByRole('button', { name: 'Cadastrar', exact: true });
  await register.click();
  await expect(page.getByText('Informe o nome do feriado.', { exact: true })).toBeVisible();

  await page.getByLabel('Nome', { exact: true }).fill(holidayName);
  await register.click();
  const holiday = page.getByRole('row').filter({ has: page.getByRole('cell', { name: holidayName }) });
  await expect(holiday.getByRole('cell', { name: /Municipal$/ })).toBeVisible();
});

test('colaborador solicita ajuste e admin confirma a aprovação', async ({ page }, testInfo) => {
  await signInAsAdmin(page);
  const project = testInfo.project.name;
  const worker = {
    ...WORKER,
    name: `${WORKER.name} Ajustes ${project}`,
    email: `bruno.ajustes.${project}@empresa.com`,
  };
  const reason = `Esqueci de registrar a saída no cenário E2E ${project}.`;
  await ensureUser(page, worker);

  await switchUser(page, worker);

  await page.getByRole('link', { name: 'Ponto', exact: true }).click();
  await expect(page.getByText('Novo registro', { exact: true })).toBeVisible();
  await page.getByLabel('Data', { exact: true }).fill(worker.startDate);
  await page.getByLabel('Entrada', { exact: true }).fill('08:00');
  await page.getByLabel('Saída', { exact: true }).fill('16:00');
  await page.getByLabel('Motivo do ajuste').fill(reason);
  await page.getByRole('button', { name: 'Enviar solicitação' }).click();
  await expect(page.getByRole('link', { name: 'Ver solicitações' })).toBeVisible();

  await switchUser(page, ADMIN);
  await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
  const request = page.getByRole('article').filter({ hasText: reason });
  await expect(request.getByRole('heading', { name: worker.name })).toBeVisible();
  await expect(request.getByText('Pendente', { exact: true })).toBeVisible();
  await request.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await page.locator('#confirm-dialog').getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect(request).toHaveCount(0);

  await page.getByLabel('Situação').selectOption({ label: 'Aprovada' });
  await expect(request.getByText('Aprovada', { exact: true })).toBeVisible();
  await expect(request.getByText(`Aprovada por ${ADMIN.name}`, { exact: false })).toBeVisible();
});

test('admin filtra um relatório diário e baixa CSV e PDF', async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole('link', { name: 'Relatórios', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Relatórios', exact: true })).toBeVisible();

  const reportDate = ADMIN.startDate;
  const [year, month, day] = reportDate.split('-');
  await page.getByRole('combobox', { name: 'Tipo', exact: true }).selectOption({ label: 'Diário' });
  const date = page.getByLabel('Data', { exact: true });
  await date.fill(reportDate);
  await date.press('Tab');
  await expect(
    page.getByRole('heading', { name: new RegExp(`Relatório diário .* ${day}/${month}/${year}`) }),
  ).toBeVisible();

  const filename = `relatorio-daily-${reportDate}-Ana_Administradora`;
  for (const { button, extension } of [
    { button: 'Exportar CSV', extension: 'csv' },
    { button: 'Baixar PDF', extension: 'pdf' },
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: button, exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`${filename}.${extension}`);
    expect((await stat(await download.path())).size).toBeGreaterThan(0);
  }
});
