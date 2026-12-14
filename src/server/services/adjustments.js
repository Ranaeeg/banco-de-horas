/* Solicitações de ajuste: o colaborador propõe o registro corrigido; o administrador aprova (aplica) ou rejeita. */
import crypto from 'node:crypto';
import { C, MSG } from '../../../shared/constants.js';
import * as time from '../../../shared/time.js';
import * as calc from '../../../shared/calc.js';
import { validateEntry, validateReason } from '../../../shared/validation.js';
import { assertValid, badRequest, conflict, notFound } from '../errors.js';
import { entryFromBody, snapshot } from './entries.js';
import { assertAdmin, isAdmin } from './policy.js';

const LIST_LIMIT = 200;
const { ADJUSTMENT_STATUS } = C;

export function createAdjustmentService({ repos, clock, entries }) {
  /** O colaborador pede a correção de um dia próprio. */
  function create(actor, body) {
    const source = body && typeof body === 'object' ? body : {};
    const date = source.date;
    const proposed = entryFromBody(source);
    const reason = typeof source.reason === 'string' ? source.reason.trim() : '';
    const today = time.todayISO(clock.now());
    assertValid([...validateEntry({ ...proposed, date }, today), ...validateReason(reason)]);
    return repos.tx(() => {
      if (repos.adjustments.findPending(actor.id, date)) throw conflict(MSG.adjustmentPendingExists);
      const current = repos.entries.find(actor.id, date);
      const request = repos.adjustments.insert({
        id: crypto.randomUUID(),
        userId: actor.id,
        date,
        proposed,
        current: current ? snapshot(current) : null,
        reason,
        status: ADJUSTMENT_STATUS.PENDING,
        createdAt: clock.now().toISOString(),
      });
      return repos.adjustments.findById(request.id);
    });
  }

  /** Administrador vê todas (ou de um colaborador); colaborador vê só as próprias. */
  function list(actor, { status = null, userId = null } = {}) {
    if (status && !Object.values(ADJUSTMENT_STATUS).includes(status)) throw badRequest(MSG.badRequest);
    const owner = isAdmin(actor) ? userId || null : actor.id;
    return repos.adjustments.list({ userId: owner, status, limit: LIST_LIMIT });
  }

  function pendingOrFail(id) {
    const request = repos.adjustments.findById(id);
    if (!request) throw notFound();
    if (request.status !== ADJUSTMENT_STATUS.PENDING) throw conflict(MSG.adjustmentNotPending);
    return request;
  }

  function markReviewed(actor, id, status, note) {
    const ok = repos.adjustments.review({
      id,
      status,
      reviewerId: actor.id,
      reviewerName: actor.name,
      note,
      reviewedAt: clock.now().toISOString(),
    });
    if (!ok) throw conflict(MSG.adjustmentNotPending);
  }

  /** Aprova e aplica o registro proposto (revalidado agora), tudo numa transação. */
  function approve(actor, id, body) {
    assertAdmin(actor);
    const note = body && typeof body.note === 'string' ? body.note.trim() : '';
    return repos.tx(() => {
      const request = pendingOrFail(id);
      // Um retorno batido depois do pedido não pode ser apagado pela aprovação.
      const existing = repos.entries.find(request.userId, request.date);
      const asked = JSON.stringify(calc.returnsOf(request.current));
      if (JSON.stringify(calc.returnsOf(existing)) !== asked) throw conflict(MSG.adjustmentStale);
      entries.write({
        userId: request.userId,
        date: request.date,
        content: request.proposed,
        actor,
        source: C.AUDIT_SOURCES.ADJUSTMENT,
      });
      markReviewed(actor, id, ADJUSTMENT_STATUS.APPROVED, note);
      return repos.adjustments.findById(id);
    });
  }

  function reject(actor, id, body) {
    assertAdmin(actor);
    const note = body && typeof body.note === 'string' ? body.note.trim() : '';
    assertValid(validateReason(note, MSG.rejectNoteRequired));
    return repos.tx(() => {
      pendingOrFail(id);
      markReviewed(actor, id, ADJUSTMENT_STATUS.REJECTED, note);
      return repos.adjustments.findById(id);
    });
  }

  /** O próprio colaborador desiste de uma solicitação ainda pendente. */
  function cancel(actor, id) {
    const request = repos.adjustments.findById(id);
    if (!request || request.userId !== actor.id) throw notFound();
    if (!repos.adjustments.removePending(id)) throw conflict(MSG.adjustmentNotPending);
  }

  return Object.freeze({ create, list, approve, reject, cancel });
}
