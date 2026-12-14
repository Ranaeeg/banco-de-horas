/*
 * Casos de uso de registros de ponto: lançamento manual (admin), relatório do dia, batida com o relógio do
 * servidor, exclusão e histórico. Toda gravação é validada aqui e registrada na auditoria.
 */
import crypto from 'node:crypto';
import * as calc from '../../../shared/calc.js';
import { C, MSG, PUNCH_FIELDS, RETURN_PUNCHES } from '../../../shared/constants.js';
import * as time from '../../../shared/time.js';
import { validateEntry } from '../../../shared/validation.js';
import { assertValid, badRequest, conflict, notFound } from '../errors.js';
import { assertAdmin, assertCanAccessUser, publicUser } from './policy.js';

const MONTH_RE = /^\d{4}-\d{2}$/;

/** Campos de conteúdo de um registro: é o que a auditoria compara e guarda. */
export const ENTRY_FIELDS = Object.freeze(['dayType', ...PUNCH_FIELDS, 'returns', 'activities']);

export const blankEntry = () => ({
  dayType: C.DAY_TYPES.WORK,
  clockIn: null,
  breakStart: null,
  breakEnd: null,
  clockOut: null,
  returns: [],
  activities: '',
});

export const snapshot = (entry) =>
  Object.fromEntries(ENTRY_FIELDS.map((f) => [f, f === 'returns' ? calc.returnsOf(entry) : entry[f]]));

/** Retornos do corpo: linha totalmente vazia é descartada, horário vazio vira null. */
export function returnsFromBody(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((r) => ({ start: (r && r.start) || null, end: (r && r.end) || null }))
    .filter((r) => r.start || r.end);
}

/** Converte o corpo recebido em um registro completo: horário vazio vira null, texto é aparado. */
export function entryFromBody(body) {
  const source = body && typeof body === 'object' ? body : {};
  const times = Object.fromEntries(
    PUNCH_FIELDS.map((f) => [f, source[f] === '' || source[f] == null ? null : source[f]]),
  );
  return {
    ...blankEntry(),
    ...times,
    returns: returnsFromBody(source.returns),
    dayType: source.dayType,
    activities: typeof source.activities === 'string' ? source.activities.trim() : '',
  };
}

const sameContent = (a, b) => JSON.stringify(snapshot(a)) === JSON.stringify(snapshot(b));

export function createEntryService({ repos, clock, ledger }) {
  function findUserOrFail(id) {
    const user = repos.users.findById(id);
    if (!user) throw notFound(MSG.userNotFound);
    return user;
  }

  function audit({ userId, date, action, source, actor, before, after, at }) {
    repos.audit.insert({
      userId,
      date,
      action,
      source,
      actorId: actor ? actor.id : null,
      actorName: actor ? actor.name : C.AUDIT_SOURCE_LABELS[source],
      before,
      after,
      createdAt: at,
    });
  }

  /** Um retorno que passa da meia-noite não pode cobrir a entrada do dia seguinte. */
  function assertNoNeighborOverlap(userId, date, content) {
    const covers = (end, entry) => end !== null && entry?.clockIn && time.toMinutes(entry.clockIn) < end;
    const previous = repos.entries.find(userId, time.addDays(date, -1));
    const next = repos.entries.find(userId, time.addDays(date, 1));
    if (covers(calc.overnightEnd(previous), content) || covers(calc.overnightEnd(content), next)) {
      throw badRequest(MSG.overlapsNeighbor);
    }
  }

  /**
   * Grava o conteúdo completo de um dia (valida, faz upsert e audita). Não verifica permissão:
   * quem chama já verificou. Usado também pela aprovação de ajustes e pela importação.
   */
  function write({ userId, date, content, actor, source }) {
    const now = clock.now();
    const candidate = { ...content, date };
    assertValid(validateEntry(candidate, time.todayISO(now)));
    return repos.tx(() => {
      const existing = repos.entries.find(userId, date);
      if (existing && sameContent(existing, content)) return existing;
      assertNoNeighborOverlap(userId, date, content);
      const stamp = now.toISOString();
      const saved = repos.entries.upsert({
        ...snapshot(content),
        id: existing ? existing.id : crypto.randomUUID(),
        userId,
        date,
        createdAt: existing ? existing.createdAt : stamp,
        updatedAt: stamp,
      });
      audit({
        userId,
        date,
        action: existing ? C.AUDIT_ACTIONS.UPDATE : C.AUDIT_ACTIONS.CREATE,
        source,
        actor,
        before: existing ? snapshot(existing) : null,
        after: snapshot(saved),
        at: stamp,
      });
      return saved;
    });
  }

  function assertDate(date) {
    if (!time.isISODate(date)) throw badRequest(MSG.invalidDate);
  }

  /** Um dia de um usuário, com eventual feriado e solicitação de ajuste pendente. */
  function getDay(actor, userId, date) {
    assertCanAccessUser(actor, userId);
    assertDate(date);
    findUserOrFail(userId);
    return {
      date,
      entry: repos.entries.find(userId, date),
      holiday: ledger.holidayMap().get(date) || null,
      pendingAdjustment: repos.adjustments.findPending(userId, date),
    };
  }

  /** Registros de um mês (AAAA-MM), cada um com horas trabalhadas e saldo calculados no servidor. */
  function listMonth(actor, userId, month) {
    assertCanAccessUser(actor, userId);
    if (!MONTH_RE.test(month || '') || !time.isISODate(`${month}-01`)) throw badRequest(MSG.invalidDate);
    const user = findUserOrFail(userId);
    const now = clock.now();
    const from = `${month}-01`;
    const holidays = ledger.holidayMap();
    const rows = repos.entries
      .listByUserBetween(userId, from, time.endOfMonth(from))
      .map((e) => calc.dayResult(user, e.date, e, time.todayISO(now), time.nowMinutes(now), holidays))
      .reverse();
    return { user: publicUser(user), month, rows };
  }

  /** Lançamento manual completo de um dia: exclusivo de administradores (colaboradores pedem ajuste). */
  function save(actor, userId, date, body) {
    assertAdmin(actor);
    assertDate(date);
    findUserOrFail(userId);
    return write({ userId, date, content: entryFromBody(body), actor, source: C.AUDIT_SOURCES.MANUAL });
  }

  function remove(actor, userId, date) {
    assertAdmin(actor);
    assertDate(date);
    repos.tx(() => {
      const existing = repos.entries.find(userId, date);
      if (!existing) throw notFound();
      repos.entries.remove(userId, date);
      audit({
        userId,
        date,
        action: C.AUDIT_ACTIONS.DELETE,
        source: C.AUDIT_SOURCES.MANUAL,
        actor,
        before: snapshot(existing),
        after: null,
        at: clock.now().toISOString(),
      });
    });
  }

  /** Relatório do dia (atividades): o próprio colaborador ou um administrador. Não mexe nos horários. */
  function saveActivities(actor, userId, date, body) {
    assertCanAccessUser(actor, userId);
    assertDate(date);
    findUserOrFail(userId);
    const text = body && typeof body.activities === 'string' ? body.activities.trim() : '';
    const current = repos.entries.find(userId, date);
    const content = { ...(current ? snapshot(current) : blankEntry()), activities: text };
    return write({ userId, date, content, actor, source: C.AUDIT_SOURCES.ACTIVITIES });
  }

  /** Conteúdo do dia com a batida aplicada. */
  function punched(current, field, hhmm) {
    const content = current ? snapshot(current) : blankEntry();
    if (field === 'returnIn') return { ...content, returns: [...content.returns, { start: hhmm, end: null }] };
    if (field === 'returnOut') {
      const open = content.returns.at(-1);
      return { ...content, returns: [...content.returns.slice(0, -1), { start: open.start, end: hhmm }] };
    }
    return { ...content, [field]: hhmm };
  }

  /**
   * Batida em tempo real com o relógio do servidor, na jornada de hoje. A exceção é a saída de um retorno
   * iniciado ontem e ainda aberto: ela encerra o dia em que o retorno começou.
   */
  function punch(actor, field) {
    if (!PUNCH_FIELDS.includes(field) && !RETURN_PUNCHES.includes(field)) throw badRequest(MSG.punchInvalidField);
    const now = clock.now();
    const today = time.todayISO(now);
    let date = today;
    let current = repos.entries.find(actor.id, today);
    let allowed = !calc.isOffDay(current) && calc.nextPunches(current, true).includes(field);
    // Só enquanto o dia novo não começou: depois disso o horário já pertence a hoje.
    if (field === 'returnOut' && !allowed && !current?.clockIn) {
      const yesterday = repos.entries.find(actor.id, time.addDays(today, -1));
      if (calc.carriedReturn(yesterday, today, time.nowMinutes(now))) {
        current = yesterday;
        date = yesterday.date;
        allowed = true;
      }
    }
    if (!allowed) throw conflict(MSG.punchNotAllowed);

    const hhmm = time.nowHHMM(now);
    const content = punched(current, field, hhmm);
    // A única forma de uma batida permitida falhar na validação é repetir o mesmo minuto da anterior.
    if (validateEntry({ ...content, date }, today).length) throw conflict(MSG.punchTooSoon);
    const entry = write({ userId: actor.id, date, content, actor, source: C.AUDIT_SOURCES.PUNCH });
    return { entry, field, time: hhmm };
  }

  function history(actor, userId, date) {
    assertCanAccessUser(actor, userId);
    assertDate(date);
    return repos.audit.listByEntry(userId, date);
  }

  return Object.freeze({ write, getDay, listMonth, save, remove, saveActivities, punch, history });
}
