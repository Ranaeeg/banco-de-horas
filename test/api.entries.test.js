/* API: batida com relógio do servidor, lançamento manual com auditoria, relatórios (JSON/CSV/PDF) e feriados. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { C, MSG } from '../shared/constants.js';
import { startWithUsers } from './helpers.js';

// 2026-12-02 é quarta-feira.
describe('batida de ponto com o relógio do servidor', () => {
  let ctx;
  before(async () => {
    ctx = await startWithUsers({ now: '2026-12-02T08:03:00-03:00' });
  });
  after(() => ctx.close());

  test('a hora gravada é a do servidor; o horário enviado pelo navegador é ignorado', async () => {
    const res = await ctx.worker.post('/api/punch', { field: 'clockIn', time: '06:00' });
    assert.equal(res.status, 201);
    assert.deepEqual([res.body.time, res.body.entry.clockIn, res.body.entry.date], ['08:03', '08:03', '2026-12-02']);
  });

  test('batida fora de ordem é recusada', async () => {
    const res = await ctx.worker.post('/api/punch', { field: 'breakEnd' });
    assert.deepEqual([res.status, res.body.errors], [409, [MSG.punchNotAllowed]]);
  });

  test('duas batidas no mesmo minuto são bloqueadas', async () => {
    const res = await ctx.worker.post('/api/punch', { field: 'breakStart' });
    assert.deepEqual([res.status, res.body.errors], [409, [MSG.punchTooSoon]]);
  });

  test('tipo de batida desconhecido é recusado', async () => {
    const res = await ctx.worker.post('/api/punch', { field: 'cafe' });
    assert.deepEqual([res.status, res.body.errors], [400, [MSG.punchInvalidField]]);
  });

  test('jornada completa: intervalo, retorno e saída; o dashboard mostra o saldo do dia', async () => {
    for (const [at, field] of [
      ['12:00', 'breakStart'],
      ['13:00', 'breakEnd'],
      ['17:30', 'clockOut'],
    ]) {
      ctx.clock.set(`2026-12-02T${at}:00-03:00`);
      assert.equal((await ctx.worker.post('/api/punch', { field })).status, 201);
    }
    const dash = (await ctx.worker.get('/api/dashboard')).body;
    assert.equal(dash.day.status, C.STATUS.DONE);
    assert.equal(dash.day.worked, 8 * 60 + 27);
    assert.deepEqual(dash.nextPunches, ['returnIn']);
    // Segunda e terça sem registro (faltas, -16h) + quarta +27min.
    assert.equal(dash.accumulated, -16 * 60 + 27);
  });

  test('cada batida fica registrada no histórico como "batida de ponto"', async () => {
    const res = await ctx.worker.get(`/api/users/${ctx.workerUser.id}/entries/2026-12-02/history`);
    assert.equal(res.body.history.length, 4);
    assert.ok(res.body.history.every((h) => h.source === C.AUDIT_SOURCES.PUNCH && h.actorName === ctx.workerUser.name));
  });
});

describe('lançamento manual (administrador) e auditoria', () => {
  let ctx;
  let path;
  before(async () => {
    ctx = await startWithUsers({ now: '2026-12-04T18:00:00-03:00' });
    path = `/api/users/${ctx.workerUser.id}/entries/2026-12-01`;
  });
  after(() => ctx.close());

  test('saída anterior à entrada é recusada com a mensagem de validação', async () => {
    const res = await ctx.admin.put(path, { dayType: 'work', clockIn: '13:00', clockOut: '12:00' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.errors, [MSG.order('Saída (12:00)', 'Entrada (13:00)')]);
  });

  test('horário em data futura é recusado', async () => {
    const res = await ctx.admin.put(`/api/users/${ctx.workerUser.id}/entries/2026-12-10`, {
      dayType: 'work',
      clockIn: '08:00',
    });
    assert.deepEqual([res.status, res.body.errors], [400, [MSG.futureTimes]]);
  });

  test('registro corrigido é salvo e a alteração seguinte guarda quem alterou e o valor anterior', async () => {
    const created = await ctx.admin.put(path, {
      dayType: 'work',
      clockIn: '08:00',
      breakStart: '12:00',
      breakEnd: '13:00',
      clockOut: '17:00',
      activities: '  Relatório mensal  ',
    });
    assert.equal(created.status, 200);
    assert.equal(created.body.entry.activities, 'Relatório mensal');

    ctx.clock.set('2026-12-04T18:05:00-03:00');
    assert.equal((await ctx.admin.put(path, { ...created.body.entry, clockOut: '18:00' })).status, 200);

    const { history } = (await ctx.worker.get(`${path}/history`)).body;
    assert.deepEqual(
      history.map((h) => h.action),
      [C.AUDIT_ACTIONS.UPDATE, C.AUDIT_ACTIONS.CREATE],
    );
    const [update] = history;
    assert.equal(update.actorName, ctx.adminUser.name);
    assert.equal(update.before.clockOut, '17:00');
    assert.equal(update.after.clockOut, '18:00');
    assert.equal(update.createdAt, new Date('2026-12-04T18:05:00-03:00').toISOString());
  });

  test('salvar sem mudanças não gera histórico novo', async () => {
    const before = (await ctx.admin.get(`${path}/history`)).body.history.length;
    const current = (await ctx.admin.get(path)).body.entry;
    await ctx.admin.put(path, current);
    assert.equal((await ctx.admin.get(`${path}/history`)).body.history.length, before);
  });

  test('um único registro por colaborador e dia: salvar de novo na mesma data substitui', async () => {
    const res = await ctx.admin.get(`/api/users/${ctx.workerUser.id}/entries?month=2026-12`);
    assert.equal(res.body.rows.filter((r) => r.date === '2026-12-01').length, 1);
    assert.equal(res.body.rows[0].balance, 60);
  });

  test('colaborador escreve o relatório do dia sem conseguir mudar os horários', async () => {
    const res = await ctx.worker.put(`${path}/activities`, { activities: 'Fechamento', clockOut: '23:00' });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.entry.activities, res.body.entry.clockOut], ['Fechamento', '18:00']);
  });

  test('exclusão fica no histórico com o valor anterior', async () => {
    assert.equal((await ctx.admin.del(path)).status, 204);
    const [last] = (await ctx.admin.get(`${path}/history`)).body.history;
    assert.deepEqual([last.action, last.before.clockIn, last.after], [C.AUDIT_ACTIONS.DELETE, '08:00', null]);
    assert.equal((await ctx.admin.del(path)).status, 404);
  });
});

describe('relatórios e feriados', () => {
  let ctx;
  let query;
  before(async () => {
    // Hoje é sábado, 05/12: segunda (30/11) a quinta (03/12) com 8h30 cada; sexta sem registro.
    ctx = await startWithUsers({ now: '2026-12-05T10:00:00-03:00' });
    for (const date of ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']) {
      await ctx.admin.put(`/api/users/${ctx.workerUser.id}/entries/${date}`, {
        dayType: 'work',
        clockIn: '08:00',
        breakStart: '12:00',
        breakEnd: '13:00',
        clockOut: '17:30',
        activities: `Atividade de ${date}`,
      });
    }
    query = `userId=${ctx.workerUser.id}&type=weekly&ref=2026-12-02`;
  });
  after(() => ctx.close());

  test('relatório semanal: totais calculados no servidor (sexta sem registro conta como falta)', async () => {
    const res = await ctx.worker.get(`/api/reports?${query}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.period, {
      from: '2026-11-30',
      to: '2026-12-06',
      title: 'Semana de 30/11/2026 a 06/12/2026',
    });
    assert.deepEqual(
      [res.body.totals.worked, res.body.totals.expected, res.body.totals.balance],
      [4 * 510, 5 * 480, -360],
    );
    assert.equal(res.body.rows.find((r) => r.date === '2026-12-04').situation, 'Falta');
    assert.equal(res.body.visibleRows.length, 6); // até hoje (sábado); domingo é futuro
  });

  test('feriado cadastrado zera a jornada prevista e vale para o relatório na hora', async () => {
    const created = await ctx.admin.post('/api/holidays', {
      date: '2026-12-04',
      name: 'Aniversário da cidade',
      scope: 'municipal',
    });
    assert.equal(created.status, 201);
    const res = await ctx.worker.get(`/api/reports?${query}`);
    assert.deepEqual([res.body.totals.expected, res.body.totals.balance], [4 * 480, 120]);
    assert.equal(res.body.rows.find((r) => r.date === '2026-12-04').situation, 'Feriado: Aniversário da cidade');
  });

  test('feriado: duplicado na mesma data dá 400 e colaborador não cadastra', async () => {
    const dup = await ctx.admin.post('/api/holidays', { date: '2026-12-04', name: 'Outro', scope: 'national' });
    assert.deepEqual([dup.status, dup.body.errors], [400, [MSG.holidayTaken]]);
    assert.equal(
      (await ctx.worker.post('/api/holidays', { date: '2026-12-25', name: 'Natal', scope: 'national' })).status,
      403,
    );
    assert.equal((await ctx.worker.get('/api/holidays')).body.holidays.length, 1);
  });

  test('dias de trabalho configuráveis: escala segunda a quinta muda o previsto', async () => {
    await ctx.admin.put(`/api/users/${ctx.workerUser.id}`, { workdays: [1, 2, 3, 4] });
    const res = await ctx.worker.get(`/api/reports?${query}`);
    assert.equal(res.body.totals.expected, 4 * 480);
  });

  test('tipo de relatório inválido e data inválida dão 400', async () => {
    assert.equal((await ctx.worker.get('/api/reports?type=anual&ref=2026-12-01')).status, 400);
    assert.equal((await ctx.worker.get('/api/reports?type=daily&ref=ontem')).status, 400);
  });

  test('exportação CSV: BOM UTF-8, separador ";" e anexo com nome do colaborador', async () => {
    const res = await ctx.worker.request('GET', `/api/reports/csv?${query}`, { raw: true });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.match(res.headers.get('content-disposition'), /relatorio-weekly-2026-11-30-Bruno_Colaborador\.csv/);
    // fetch().text() removeria o BOM; conferimos os bytes.
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const body = bytes.subarray(3).toString('utf8');
    assert.ok(body.startsWith('"Colaborador";"Bruno Colaborador"'));
    assert.match(body, /"01\/12\/2026";"Terça";"Dia normal";"08:00";"12:00";"13:00";"17:30";"8h30";"8h00";"\+0h30"/);
  });

  test('exportação PDF gerada no servidor', async () => {
    const res = await ctx.worker.request('GET', `/api/reports/pdf?${query}`, { raw: true });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.ok(bytes.length > 1500);
  });

  test('feriado excluído deixa de valer', async () => {
    const [h] = (await ctx.admin.get('/api/holidays')).body.holidays;
    assert.equal((await ctx.admin.del(`/api/holidays/${h.id}`)).status, 204);
    assert.equal((await ctx.admin.del(`/api/holidays/${h.id}`)).status, 404);
  });
});
