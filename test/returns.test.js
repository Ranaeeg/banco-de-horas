/* Retornos ao trabalho após a saída: cálculo, validação, batida em tempo real, meia-noite e ajustes. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import * as calc from '../shared/calc.js';
import { C, MSG } from '../shared/constants.js';
import { validateEntry } from '../shared/validation.js';
import { ADMIN, startWithUsers, WORKER } from './helpers.js';

const day = (returns, extra = {}) => ({
  date: '2026-12-02',
  dayType: 'work',
  clockIn: '08:00',
  breakStart: '12:00',
  breakEnd: '13:00',
  clockOut: '17:00',
  activities: '',
  returns,
  ...extra,
});
const errorsOf = (returns, extra) => validateEntry(day(returns, extra), '2026-12-02');

describe('cálculo e validação dos retornos', () => {
  test('o retorno soma ao dia e o tempo em casa não conta', () => {
    assert.equal(calc.workedMinutes(day([{ start: '19:00', end: '21:00' }])), 600);
    assert.equal(
      calc.workedMinutes(
        day([
          { start: '19:00', end: '20:00' },
          { start: '22:00', end: '22:30' },
        ]),
      ),
      570,
    );
  });

  test('retorno que passa da meia-noite conta no dia em que começou', () => {
    assert.deepEqual(errorsOf([{ start: '23:00', end: '01:00' }]), []);
    assert.equal(calc.workedMinutes(day([{ start: '23:00', end: '01:00' }])), 600);
  });

  test('retorno em aberto conta até agora; sem relógio, só o que já foi fechado', () => {
    const entry = day([{ start: '19:00', end: null }]);
    assert.equal(calc.workedMinutes(entry, 20 * 60), 540);
    assert.equal(calc.workedMinutes(entry), 480);
  });

  test('recusa retorno sem saída, sobreposto, sem duração, invertido ou aberto antes do último', () => {
    assert.deepEqual(errorsOf([{ start: '19:00', end: '21:00' }], { clockOut: null }), [MSG.returnNeedsClockOut]);
    for (const returns of [
      [{ start: '16:00', end: '18:00' }],
      [{ start: '19:00', end: '19:00' }],
      [{ start: '19:00', end: '18:00' }],
      [
        { start: '19:00', end: null },
        { start: '22:00', end: '23:00' },
      ],
      [
        { start: '19:00', end: '21:00' },
        { start: '20:00', end: '22:00' },
      ],
      [{ start: null, end: '21:00' }],
      [
        { start: '23:00', end: '01:00' },
        { start: '23:30', end: '23:45' },
      ],
    ]) {
      assert.notDeepEqual(errorsOf(returns), [], JSON.stringify(returns));
    }
  });
});

describe('batida do retorno com o relógio do servidor', () => {
  let ctx;
  let path;
  const at = (date, hhmm) => ctx.clock.set(`${date}T${hhmm}:00-03:00`);
  const punch = async (field) => ctx.worker.post('/api/punch', { field });
  const dash = async () => (await ctx.worker.get('/api/dashboard')).body;

  before(async () => {
    ctx = await startWithUsers({ now: '2026-12-02T08:00:00-03:00', env: { SESSION_TTL_HOURS: '1000' } });
    path = `/api/users/${ctx.workerUser.id}/entries/2026-12-02`;
    for (const [hhmm, field] of [
      ['08:00', 'clockIn'],
      ['12:00', 'breakStart'],
      ['13:00', 'breakEnd'],
      ['17:00', 'clockOut'],
    ]) {
      at('2026-12-02', hhmm);
      assert.equal((await punch(field)).status, 201);
    }
  });
  after(() => ctx.close());

  test('depois da saída é possível voltar, sair de novo e voltar outra vez', async () => {
    assert.deepEqual((await dash()).nextPunches, ['returnIn']);
    at('2026-12-02', '19:00');
    assert.equal((await punch('returnIn')).status, 201);
    at('2026-12-02', '20:00');
    let s = await dash();
    assert.deepEqual([s.day.status, s.day.worked, s.nextPunches], [C.STATUS.WORKING, 540, ['returnOut']]);
    at('2026-12-02', '21:00');
    assert.equal((await punch('returnOut')).status, 201);
    s = await dash();
    assert.deepEqual([s.day.status, s.day.worked, s.nextPunches], [C.STATUS.DONE, 600, ['returnIn']]);
    assert.equal(s.entry.clockOut, '17:00');
  });

  test('retorno aberto na virada do dia é encerrado no dia em que começou', async () => {
    at('2026-12-02', '23:00');
    assert.equal((await punch('returnIn')).status, 201);
    at('2026-12-03', '00:30');
    const s = await dash();
    assert.deepEqual(s.nextPunches, ['returnOut', 'clockIn']);
    assert.deepEqual(s.carried, { date: '2026-12-02', start: '23:00' });
    assert.deepEqual(s.openPast, []);
    assert.equal((await punch('returnOut')).status, 201);
    const saved = (await ctx.worker.get(path)).body.entry;
    assert.deepEqual(saved.returns, [
      { start: '19:00', end: '21:00' },
      { start: '23:00', end: '00:30' },
    ]);
    assert.equal(calc.workedMinutes(saved), 690);
    assert.equal((await dash()).carried, null);
  });

  test('retorno esquecido há mais de 12 horas vira pendência e não é fechado pela batida', async () => {
    at('2026-12-03', '08:00');
    await punch('clockIn');
    at('2026-12-03', '12:00');
    await punch('clockOut');
    at('2026-12-03', '19:00');
    await punch('returnIn');
    at('2026-12-04', '09:00');
    const s = await dash();
    assert.deepEqual([s.carried, s.nextPunches, s.openPast], [null, ['clockIn'], ['2026-12-03']]);
    assert.equal((await punch('returnOut')).status, 409);
  });

  test('relatórios CSV e PDF mostram os retornos', async () => {
    const csv = await ctx.worker.get('/api/reports/csv?type=daily&ref=2026-12-02');
    assert.match(csv.body, /"Retornos"/);
    assert.match(csv.body, /19:00–21:00; 23:00–00:30/);
    const pdf = await ctx.worker.get('/api/reports/pdf?type=daily&ref=2026-12-02', { raw: true });
    assert.equal(pdf.status, 200);
  });

  test('ajuste pedido antes de um retorno não apaga o retorno ao ser aprovado', async () => {
    at('2026-12-04', '08:00');
    await punch('clockIn');
    at('2026-12-04', '17:00');
    await punch('clockOut');
    const request = await ctx.worker.post('/api/adjustments', {
      date: '2026-12-04',
      dayType: 'work',
      clockIn: '08:00',
      clockOut: '17:30',
      reason: 'saí mais tarde',
    });
    assert.equal(request.status, 201);
    at('2026-12-04', '19:00');
    await punch('returnIn');
    const approved = await ctx.admin.post(`/api/adjustments/${request.body.adjustment.id}/approve`, {});
    assert.deepEqual([approved.status, approved.body.errors], [409, [MSG.adjustmentStale]]);
  });

  test('o colaborador pede o lançamento de um retorno esquecido e o backup o preserva', async () => {
    at('2026-12-05', '10:00');
    const request = await ctx.worker.post('/api/adjustments', {
      date: '2026-12-01',
      dayType: 'work',
      clockIn: '08:00',
      clockOut: '17:00',
      returns: [{ start: '19:00', end: '20:00' }],
      reason: 'voltei ao trabalho à noite',
    });
    assert.equal(request.status, 201);
    const approved = await ctx.admin.post(`/api/adjustments/${request.body.adjustment.id}/approve`, {});
    assert.equal(approved.status, 200);
    const backup = (await ctx.admin.get('/api/backup')).body;
    assert.equal(backup.schemaVersion, 3);
    const entry = backup.entries.find((e) => e.date === '2026-12-01');
    assert.deepEqual(entry.returns, [{ start: '19:00', end: '20:00' }]);
    assert.equal((await ctx.admin.post('/api/backup/import', backup)).status, 200);
    const again = (await ctx.admin.get('/api/backup')).body.entries.find((e) => e.date === '2026-12-01');
    assert.deepEqual(again.returns, entry.returns);
  });
});

describe('bordas entre dias e importação', () => {
  let ctx;
  const at = (date, hhmm) => ctx.clock.set(`${date}T${hhmm}:00-03:00`);
  const path = (date) => `/api/users/${ctx.workerUser.id}/entries/${date}`;
  const overnight = {
    dayType: 'work',
    clockIn: '08:00',
    clockOut: '17:00',
    returns: [{ start: '23:00', end: '01:00' }],
  };

  before(async () => {
    ctx = await startWithUsers({ now: '2026-12-04T12:00:00-03:00', env: { SESSION_TTL_HOURS: '1000' } });
  });
  after(() => ctx.close());

  test('depois de um retorno que virou a noite não se oferece outro retorno', () => {
    assert.deepEqual(calc.nextPunches(day([{ start: '23:00', end: '01:00' }]), true), []);
  });

  test('a mesma hora não é contada em dois dias', async () => {
    assert.equal((await ctx.admin.put(path('2026-12-01'), overnight)).status, 200);
    const next = await ctx.admin.put(path('2026-12-02'), { dayType: 'work', clockIn: '00:30' });
    assert.deepEqual([next.status, next.body.errors], [400, [MSG.overlapsNeighbor]]);

    await ctx.admin.put(path('2026-12-03'), { dayType: 'work', clockIn: '00:30', clockOut: '08:00' });
    const previous = await ctx.admin.put(path('2026-12-02'), overnight);
    assert.deepEqual([previous.status, previous.body.errors], [400, [MSG.overlapsNeighbor]]);
  });

  test('retorno de ontem não é encerrado pela batida depois que o dia novo começou', async () => {
    at('2026-12-07', '08:00');
    await ctx.worker.post('/api/auth/login', { email: WORKER.email, password: WORKER.password });
    for (const [date, hhmm, field] of [
      ['2026-12-07', '08:00', 'clockIn'],
      ['2026-12-07', '17:00', 'clockOut'],
      ['2026-12-07', '23:00', 'returnIn'],
      ['2026-12-08', '00:30', 'clockIn'],
    ]) {
      at(date, hhmm);
      assert.equal((await ctx.worker.post('/api/punch', { field })).status, 201, field);
    }
    at('2026-12-08', '01:00');
    assert.equal((await ctx.worker.post('/api/punch', { field: 'returnOut' })).status, 409);
  });

  test('backup com retornos em formato errado é recusado, sem apagar os existentes', async () => {
    await ctx.admin.post('/api/auth/login', { email: ADMIN.email, password: ADMIN.password });
    const backup = (await ctx.admin.get('/api/backup')).body;
    backup.entries.find((e) => e.date === '2026-12-01').returns = { start: '23:00', end: '01:00' };
    const res = await ctx.admin.post('/api/backup/import', backup);
    assert.equal(res.status, 400);
    assert.deepEqual((await ctx.admin.get(path('2026-12-01'))).body.entry.returns, overnight.returns);
  });
});
