/* API: solicitação de ajuste (colaborador pede, administrador aprova ou rejeita). */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { C, MSG } from '../shared/constants.js';
import { startWithUsers } from './helpers.js';

describe('solicitação de ajuste', () => {
  let ctx;
  const proposal = {
    date: '2026-12-01',
    dayType: 'work',
    clockIn: '08:00',
    breakStart: '12:00',
    breakEnd: '13:00',
    clockOut: '17:00',
    reason: 'Esqueci de bater o ponto na terça.',
  };
  before(async () => {
    ctx = await startWithUsers({ now: '2026-12-03T10:00:00-03:00' });
  });
  after(() => ctx.close());

  test('pedido com horários inválidos ou sem motivo é recusado com as mensagens', async () => {
    const res = await ctx.worker.post('/api/adjustments', { ...proposal, clockOut: '07:00', reason: '' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.errors, [
      MSG.order('Saída (07:00)', 'Fim do intervalo (13:00)'),
      MSG.reasonRequired(C.MIN_REASON_LENGTH),
    ]);
  });

  test('colaborador envia o pedido; ele fica pendente e não altera o registro ainda', async () => {
    const res = await ctx.worker.post('/api/adjustments', proposal);
    assert.equal(res.status, 201);
    assert.equal(res.body.adjustment.status, C.ADJUSTMENT_STATUS.PENDING);
    const day = (await ctx.worker.get(`/api/users/${ctx.workerUser.id}/entries/2026-12-01`)).body;
    assert.equal(day.entry, null);
    assert.equal(day.pendingAdjustment.id, res.body.adjustment.id);
  });

  test('não pode haver dois pedidos pendentes para o mesmo dia', async () => {
    const res = await ctx.worker.post('/api/adjustments', proposal);
    assert.deepEqual([res.status, res.body.errors], [409, [MSG.adjustmentPendingExists]]);
  });

  test('colaborador não aprova o próprio pedido', async () => {
    const [mine] = (await ctx.worker.get('/api/adjustments')).body.adjustments;
    assert.equal((await ctx.worker.post(`/api/adjustments/${mine.id}/approve`)).status, 403);
  });

  test('administrador vê o pedido pendente, aprova e o registro é aplicado com auditoria', async () => {
    const dash = (await ctx.admin.get('/api/dashboard')).body;
    assert.equal(dash.pendingAdjustments, 1);
    const [pending] = (await ctx.admin.get('/api/adjustments?status=pending')).body.adjustments;
    assert.equal(pending.userName, ctx.workerUser.name);

    const res = await ctx.admin.post(`/api/adjustments/${pending.id}/approve`);
    assert.equal(res.status, 200);
    assert.deepEqual(
      [res.body.adjustment.status, res.body.adjustment.reviewerName],
      [C.ADJUSTMENT_STATUS.APPROVED, ctx.adminUser.name],
    );

    const day = (await ctx.worker.get(`/api/users/${ctx.workerUser.id}/entries/2026-12-01`)).body;
    assert.equal(day.entry.clockOut, '17:00');
    assert.equal(day.pendingAdjustment, null);
    const [audit] = (await ctx.worker.get(`/api/users/${ctx.workerUser.id}/entries/2026-12-01/history`)).body.history;
    assert.deepEqual([audit.source, audit.actorName], [C.AUDIT_SOURCES.ADJUSTMENT, ctx.adminUser.name]);

    const again = await ctx.admin.post(`/api/adjustments/${pending.id}/approve`);
    assert.deepEqual([again.status, again.body.errors], [409, [MSG.adjustmentNotPending]]);
  });

  test('rejeição exige motivo e não altera o registro', async () => {
    const created = await ctx.worker.post('/api/adjustments', {
      ...proposal,
      clockOut: '19:00',
      reason: 'Fiquei até mais tarde.',
    });
    const { id } = created.body.adjustment;
    const noNote = await ctx.admin.post(`/api/adjustments/${id}/reject`, { note: '' });
    assert.deepEqual([noNote.status, noNote.body.errors], [400, [MSG.rejectNoteRequired]]);
    const res = await ctx.admin.post(`/api/adjustments/${id}/reject`, { note: 'Sem registro na portaria.' });
    assert.deepEqual([res.status, res.body.adjustment.status], [200, C.ADJUSTMENT_STATUS.REJECTED]);
    const day = (await ctx.worker.get(`/api/users/${ctx.workerUser.id}/entries/2026-12-01`)).body;
    assert.equal(day.entry.clockOut, '17:00');
  });

  test('colaborador cancela o próprio pedido pendente, mas não o de outra pessoa', async () => {
    const created = await ctx.worker.post('/api/adjustments', {
      ...proposal,
      date: '2026-12-02',
      reason: 'Saí mais cedo.',
    });
    const { id } = created.body.adjustment;
    assert.equal((await ctx.admin.del(`/api/adjustments/${id}`)).status, 404);
    assert.equal((await ctx.worker.del(`/api/adjustments/${id}`)).status, 204);
    assert.equal((await ctx.worker.del(`/api/adjustments/${id}`)).status, 404);
  });

  test('colaborador só lista os próprios pedidos', async () => {
    await ctx.admin.post('/api/adjustments', { ...proposal, reason: 'Pedido da própria administradora.' });
    const mine = (await ctx.worker.get(`/api/adjustments?userId=${ctx.adminUser.id}`)).body.adjustments;
    assert.ok(mine.length > 0);
    assert.ok(mine.every((a) => a.userId === ctx.workerUser.id));
  });
});
