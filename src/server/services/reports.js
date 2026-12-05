/* Relatórios diário, semanal e mensal calculados no servidor (base para JSON, CSV e PDF). */
import * as calc from '../../../shared/calc.js';
import { C, MSG } from '../../../shared/constants.js';
import * as time from '../../../shared/time.js';
import { badRequest, notFound } from '../errors.js';
import { assertCanAccessUser, publicUser } from './policy.js';

const { REPORT_TYPES } = C;

export function periodOf(type, ref) {
  if (type === REPORT_TYPES.DAILY) {
    return { from: ref, to: ref, title: `${time.weekdayName(ref)}, ${time.formatDateBR(ref)}` };
  }
  if (type === REPORT_TYPES.WEEKLY) {
    const from = time.startOfWeek(ref);
    const to = time.endOfWeek(ref);
    return { from, to, title: `Semana de ${time.formatDateBR(from)} a ${time.formatDateBR(to)}` };
  }
  const from = time.startOfMonth(ref);
  return { from, to: time.endOfMonth(ref), title: time.monthLabel(ref).replace(/^./, (c) => c.toUpperCase()) };
}

export function situation(r) {
  if (r.future) return 'Futuro';
  if (r.beforeStart) return 'Antes do início';
  if (r.pending) return 'Em andamento';
  if (calc.isOffDay(r.entry)) return 'Folga / abono';
  if (r.status === C.STATUS.INCOMPLETE) return 'Sem saída';
  if (r.holiday && (!r.entry || !r.entry.clockIn)) return `Feriado: ${r.holiday}`;
  if (!r.entry || !r.entry.clockIn) return r.expected ? 'Falta' : 'Sem jornada prevista';
  return r.holiday ? `Trabalho em feriado: ${r.holiday}` : 'Normal';
}

/** Aceita AAAA-MM-DD ou AAAA-MM (mês). */
function parseRef(ref) {
  const value = typeof ref === 'string' && ref.length === 7 ? `${ref}-01` : ref;
  if (!time.isISODate(value)) throw badRequest(MSG.invalidDate);
  return value;
}

export function createReportService({ repos, clock, ledger }) {
  function build(actor, { userId, type, ref }) {
    const targetId = userId || actor.id;
    assertCanAccessUser(actor, targetId);
    if (!Object.values(REPORT_TYPES).includes(type)) throw badRequest(MSG.reportTypeInvalid);
    const reference = parseRef(ref);
    const user = repos.users.findById(targetId);
    if (!user) throw notFound(MSG.userNotFound);

    const now = clock.now();
    const today = time.todayISO(now);
    const period = periodOf(type, reference);
    const entries = repos.entries.listByUser(user.id);
    const holidays = ledger.holidayMap();
    const rows = calc
      .periodRows(user, entries, period.from, period.to, today, time.nowMinutes(now), holidays)
      .map((r) => ({ ...r, situation: situation(r) }));
    return {
      generatedAt: now.toISOString(),
      today,
      user: publicUser(user),
      type,
      period,
      rows,
      // Dias futuros só poluem a tabela; ficam de fora (exceto no diário, que mostra o dia escolhido).
      visibleRows: type === REPORT_TYPES.DAILY ? rows : rows.filter((r) => !r.future),
      totals: calc.totals(rows),
      fullExpected: rows.reduce((sum, r) => sum + (r.beforeStart ? 0 : r.expected), 0),
      accumulated: calc.accumulatedBalance(user, entries, period.to, today, holidays),
      accumulatedUntil: period.to < today ? period.to : today,
    };
  }

  return Object.freeze({ build });
}
