/*
 * Regras puras de cálculo do banco de horas. Sem acesso a armazenamento nem DOM.
 * O servidor é quem calcula os saldos oficiais; o navegador usa apenas workedMinutes para prévia.
 *
 * `holidays` é um Map de data ISO -> nome do feriado. Feriado zera a jornada prevista.
 * `user.workdays` lista os dias da semana com jornada prevista (0 = domingo ... 6 = sábado).
 */
import { C } from './constants.js';
import * as time from './time.js';

const { STATUS, DAY_TYPES } = C;
const NO_HOLIDAYS = new Map();

export const isOffDay = (entry) => Boolean(entry) && entry.dayType === DAY_TYPES.OFF;

export function status(entry, isToday) {
  if (!entry || !entry.clockIn) return STATUS.NONE;
  if (entry.clockOut) return STATUS.DONE;
  if (!isToday) return STATUS.INCOMPLETE;
  if (entry.breakStart && !entry.breakEnd) return STATUS.ON_BREAK;
  return STATUS.WORKING;
}

/**
 * Minutos trabalhados no registro. Sem saída, conta até nowMin (jornada em andamento);
 * sem saída e sem nowMin (dia passado incompleto), não há como saber o fim: retorna 0.
 */
export function workedMinutes(entry, nowMin = null) {
  if (!entry) return 0;
  const start = time.toMinutes(entry.clockIn);
  if (start === null) return 0;
  const out = time.toMinutes(entry.clockOut);
  const end = out !== null ? out : nowMin;
  if (end === null || end <= start) return 0;

  const breakStart = time.toMinutes(entry.breakStart);
  if (breakStart === null || breakStart >= end) return end - start;
  const breakEndRaw = time.toMinutes(entry.breakEnd);
  const breakEnd = breakEndRaw === null ? end : Math.min(breakEndRaw, end);
  return Math.max(0, end - start - (breakEnd - breakStart));
}

export function expectedMinutes(user, iso, entry, holidays = NO_HOLIDAYS) {
  if (isOffDay(entry)) return 0;
  if (holidays.has(iso)) return 0;
  if (!user.workdays.includes(time.weekday(iso))) return 0;
  return user.dailyMinutes;
}

/**
 * Resultado de um dia. Um dia só entra no banco depois de "fechado": dias passados sempre
 * (falta conta como saldo negativo), o dia de hoje apenas após a saída ou se for folga.
 */
export function dayResult(user, iso, entry, todayIso, nowMin = null, holidays = NO_HOLIDAYS) {
  const isToday = iso === todayIso;
  const st = status(entry, isToday);
  const worked = workedMinutes(entry, isToday ? nowMin : null);
  const expected = expectedMinutes(user, iso, entry, holidays);
  const tracked = iso >= user.startDate && iso <= todayIso;
  const openToday = isToday && st !== STATUS.DONE && !isOffDay(entry);
  const counted = tracked && !openToday;
  return {
    date: iso,
    entry: entry || null,
    status: st,
    worked,
    expected,
    balance: counted ? worked - expected : 0,
    counted,
    pending: tracked && openToday,
    future: iso > todayIso,
    beforeStart: iso < user.startDate,
    holiday: holidays.get(iso) || null,
    workday: user.workdays.includes(time.weekday(iso)),
  };
}

const indexByDate = (entries) => Object.fromEntries(entries.map((e) => [e.date, e]));

export function periodRows(user, entries, from, to, todayIso, nowMin = null, holidays = NO_HOLIDAYS) {
  const byDate = indexByDate(entries);
  return time.eachDay(from, to).map((d) => dayResult(user, d, byDate[d], todayIso, nowMin, holidays));
}

/** Totais considerando apenas os dias fechados; o dia em andamento aparece em pendingWorked. */
export function totals(rows) {
  return rows.reduce(
    (acc, r) => ({
      worked: acc.worked + (r.counted ? r.worked : 0),
      expected: acc.expected + (r.counted ? r.expected : 0),
      balance: acc.balance + r.balance,
      pendingWorked: acc.pendingWorked + (r.pending ? r.worked : 0),
      daysWorked: acc.daysWorked + (r.counted && r.worked > 0 ? 1 : 0),
    }),
    { worked: 0, expected: 0, balance: 0, pendingWorked: 0, daysWorked: 0 },
  );
}

/** Saldo acumulado desde a data de início do usuário até upToIso (limitado a hoje). */
export function accumulatedBalance(user, entries, upToIso, todayIso, holidays = NO_HOLIDAYS) {
  const initial = user.initialBalanceMinutes;
  const end = upToIso < todayIso ? upToIso : todayIso;
  if (end < user.startDate) return initial;
  return initial + totals(periodRows(user, entries, user.startDate, end, todayIso, null, holidays)).balance;
}

/** Registros de dias anteriores com entrada mas sem saída: precisam de ajuste manual. */
export const openPastEntries = (entries, todayIso) =>
  entries.filter((e) => e.date < todayIso && e.clockIn && !e.clockOut && !isOffDay(e));

/** Próximas batidas possíveis, na ordem em que devem ser oferecidas. */
export function nextPunches(entry, isToday) {
  if (!isToday) return [];
  const st = status(entry, true);
  if (st === STATUS.NONE) return ['clockIn'];
  if (st === STATUS.ON_BREAK) return ['breakEnd'];
  if (st === STATUS.WORKING) return entry.breakEnd ? ['clockOut'] : ['breakStart', 'clockOut'];
  return [];
}
