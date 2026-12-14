/* global document, window */
import { expect, test } from '@playwright/test';
import { todayISO } from '../shared/time.js';
import { signInAsAdmin } from './helpers.js';

const PAST = '2026-12-09';

const meId = async (page) => (await (await page.request.get('/api/auth/me')).json()).user.id;
const clear = (page, id, date) => page.request.delete(`/api/users/${id}/entries/${date}`, { data: {} });

test('lança um retorno esquecido pelo formulário e o total soma só o tempo trabalhado', async ({ page }) => {
  await signInAsAdmin(page);
  const id = await meId(page);
  await clear(page, id, PAST);

  await page.goto(`/#/ponto?date=${PAST}`);
  const form = page.locator('#entry-form');
  await expect(form.getByLabel('Data', { exact: true })).toHaveValue(PAST);
  await form.getByLabel('Entrada', { exact: true }).fill('08:00');
  await form.getByLabel('Saída', { exact: true }).fill('17:00');
  await form.getByRole('button', { name: '+ Adicionar período' }).click();
  await form.getByLabel('Retorno', { exact: true }).fill('19:00');
  await form.getByLabel('Saída do retorno').fill('21:00');
  await expect(form.getByText('Total trabalhado: 11h00')).toBeVisible();
  await form.getByRole('button', { name: 'Salvar', exact: true }).click();

  const editar = page.getByRole('button', { name: 'Editar registro de 09/12/2026' });
  const linha = page.getByRole('row').filter({ has: editar });
  await expect(linha.getByText('Retorno 19:00–21:00')).toBeVisible();
  await expect(linha.getByText('11h00')).toBeVisible();

  await editar.click();
  await expect(form.getByLabel('Saída do retorno')).toHaveValue('21:00');
  const semEstouro = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(semEstouro).toBe(true);
  await clear(page, id, PAST);
});

test('depois da saída o Início permite registrar o retorno e pede a nova saída', async ({ page }) => {
  await signInAsAdmin(page);
  const id = await meId(page);
  const today = todayISO();
  await clear(page, id, today);
  const saved = await page.request.put(`/api/users/${id}/entries/${today}`, {
    data: { dayType: 'work', clockIn: '00:00', clockOut: '00:01' },
  });
  expect(saved.ok(), await saved.text()).toBeTruthy();

  await page.reload();
  const hoje = page.getByRole('region', { name: 'Hoje' });
  await expect(hoje.getByText('Precisou voltar ao trabalho?', { exact: false })).toBeVisible();
  await hoje.getByRole('button', { name: 'Registrar retorno ao trabalho' }).click();
  await page.locator('#confirm-dialog').getByRole('button', { name: 'Registrar retorno ao trabalho' }).click();
  await expect(hoje.getByRole('button', { name: 'Registrar nova saída' })).toBeVisible();
  await expect(hoje.getByText('Trabalhando')).toBeVisible();
  await clear(page, id, today);
});
