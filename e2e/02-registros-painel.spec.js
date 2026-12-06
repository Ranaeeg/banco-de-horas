import { expect, test } from '@playwright/test';
import { formatDateBR } from '../shared/time.js';
import { signInAsAdmin } from './helpers.js';

test('Início mostra o resumo de hoje e o saldo e permite navegar pelo menu', async ({ page }) => {
  await signInAsAdmin(page);

  const menu = page.getByRole('navigation', { name: 'Navegação principal' });
  const inicio = menu.getByRole('link', { name: 'Início', exact: true });
  const ponto = menu.getByRole('link', { name: 'Ponto', exact: true });
  const hoje = page.getByRole('region', { name: 'Hoje' });
  const banco = page.getByRole('region', { name: 'Banco de horas' });

  await expect(inicio).toHaveAttribute('aria-current', 'page');
  await expect(hoje.getByRole('progressbar', { name: 'Progresso da jornada' })).toBeVisible();
  await expect(hoje.getByText(/^\d+h[0-5]\d$/)).toBeVisible();
  await expect(banco.getByText(/Saldo acumulado/)).toBeVisible();
  await expect(banco.getByTestId('accumulated')).toHaveText(/^[+-]?\d+h[0-5]\d$/);

  await ponto.click();
  await expect(page).toHaveURL(/#\/ponto$/);
  await expect(ponto).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Registro de ponto' })).toBeVisible();

  await inicio.click();
  await expect(page).toHaveURL(/#\/dashboard$/);
  await expect(inicio).toHaveAttribute('aria-current', 'page');
  await expect(hoje).toBeVisible();
});

test('Ponto valida, lança e exclui a jornada de hoje com reflexo no painel', async ({ page }, testInfo) => {
  await signInAsAdmin(page);

  const entrada = '08:15';
  const saida = '16:45';
  const total = '8h30';
  const atividades = `Lançamento E2E - ${testInfo.project.name}`;
  const menu = page.getByRole('navigation', { name: 'Navegação principal' });
  const inicio = menu.getByRole('link', { name: 'Início', exact: true });
  const ponto = menu.getByRole('link', { name: 'Ponto', exact: true });
  await ponto.click();

  const form = page.locator('#entry-form');
  const data = form.getByLabel('Data', { exact: true });
  await expect(data).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  const dataBR = formatDateBR(await data.inputValue());
  const editar = page.getByRole('button', { name: `Editar registro de ${dataBR}` });
  const linha = page.getByRole('row').filter({ has: editar });
  const salvar = form.getByRole('button', { name: 'Salvar', exact: true });
  const campoEntrada = form.getByLabel('Entrada', { exact: true });
  const campoSaida = form.getByLabel('Saída', { exact: true });
  const campoAtividades = form.getByLabel('Atividades desenvolvidas');

  await form.getByLabel('Tipo do dia').selectOption({ label: 'Dia normal' });
  await campoEntrada.fill('');
  await form.getByLabel('Início do intervalo', { exact: true }).fill('');
  await form.getByLabel('Fim do intervalo', { exact: true }).fill('');
  await campoSaida.fill(saida);
  await salvar.click();
  await expect(form.getByRole('alert')).toContainText('Informe o horário de entrada antes dos demais horários.');

  await campoEntrada.fill(entrada);
  await campoAtividades.fill(atividades);
  await salvar.click();
  await expect(page.getByText('Registro salvo.', { exact: true })).toBeVisible();
  await expect(form.getByRole('alert')).toBeHidden();
  await expect(linha.getByText(entrada, { exact: true })).toBeVisible();
  await expect(linha.getByText(saida, { exact: true })).toBeVisible();
  await expect(linha.getByText(total, { exact: true })).toBeVisible();

  await inicio.click();
  const hoje = page.getByRole('region', { name: 'Hoje' });
  await expect(hoje.getByText(entrada, { exact: true })).toBeVisible();
  await expect(hoje.getByText(saida, { exact: true })).toBeVisible();
  await expect(hoje.getByText(total, { exact: true })).toBeVisible();
  const relatorio = page.getByRole('textbox', { name: 'O que foi desenvolvido hoje' });
  await expect(relatorio).toHaveValue(atividades);

  await ponto.click();
  await editar.click();
  await expect(campoAtividades).toHaveValue(atividades);
  const excluir = form.getByRole('button', { name: 'Excluir', exact: true });
  const confirmacao = page.getByRole('dialog').and(page.locator('#confirm-dialog'));
  await excluir.click();
  await expect(confirmacao).toHaveAccessibleName(`Excluir o registro de ${dataBR}? Esta ação não pode ser desfeita.`);
  await confirmacao.getByRole('button', { name: 'Cancelar' }).click();
  await expect(confirmacao).toBeHidden();
  await expect(linha).toBeVisible();

  await excluir.click();
  await confirmacao.getByRole('button', { name: 'Excluir' }).click();
  await expect(confirmacao).toBeHidden();
  await expect(page.getByText('Registro excluído.', { exact: true })).toBeVisible();
  await expect(linha).toHaveCount(0);

  await inicio.click();
  await expect(hoje.getByText('0h00', { exact: true })).toBeVisible();
  await expect(relatorio).toHaveValue('');
});
