/* Regras puras de cálculo do banco de horas. Sem acesso a armazenamento nem DOM. */
(function (BH) {
  'use strict';

  const { C, time } = BH;
  const { STATUS, DAY_TYPES } = C;

  const isOffDay = (entry) => Boolean(entry) && entry.dayType === DAY_TYPES.OFF;

  function status(entry, isToday) {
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
  function workedMinutes(entry, nowMin = null) {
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

  function expectedMinutes(user, iso, entry) {
    if (isOffDay(entry)) return 0;
    if (!C.WORKDAYS.includes(time.weekday(iso))) return 0;
    return user.dailyMinutes;
  }

  /**
   * Resultado de um dia. Um dia só entra no banco depois de "fechado": dias passados sempre
   * (falta conta como saldo negativo), o dia de hoje apenas após a saída ou se for folga.
   */
  function dayResult(user, iso, entry, todayIso, nowMin = null) {
    const isToday = iso === todayIso;
    const st = status(entry, isToday);
    const worked = workedMinutes(entry, isToday ? nowMin : null);
    const expected = expectedMinutes(user, iso, entry);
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
    };
  }

  const indexByDate = (entries) => Object.fromEntries(entries.map((e) => [e.date, e]));

  function periodRows(user, entries, from, to, todayIso, nowMin = null) {
    const byDate = indexByDate(entries);
    return time.eachDay(from, to).map((d) => dayResult(user, d, byDate[d], todayIso, nowMin));
  }

  /** Totais considerando apenas os dias fechados; o dia em andamento aparece em pendingWorked. */
  function totals(rows) {
    return rows.reduce((acc, r) => ({
      worked: acc.worked + (r.counted ? r.worked : 0),
      expected: acc.expected + (r.counted ? r.expected : 0),
      balance: acc.balance + r.balance,
      pendingWorked: acc.pendingWorked + (r.pending ? r.worked : 0),
      daysWorked: acc.daysWorked + (r.counted && r.worked > 0 ? 1 : 0),
    }), { worked: 0, expected: 0, balance: 0, pendingWorked: 0, daysWorked: 0 });
  }

  /** Saldo acumulado desde a data de início do usuário até upToIso (limitado a hoje). */
  function accumulatedBalance(user, entries, upToIso, todayIso) {
    const initial = user.initialBalanceMinutes || 0;
    const end = upToIso < todayIso ? upToIso : todayIso;
    if (end < user.startDate) return initial;
    return initial + totals(periodRows(user, entries, user.startDate, end, todayIso)).balance;
  }

  /** Registros de dias anteriores com entrada mas sem saída: precisam de ajuste manual. */
  const openPastEntries = (entries, todayIso) => entries.filter(
    (e) => e.date < todayIso && e.clockIn && !e.clockOut && !isOffDay(e),
  );

  /** Próximas batidas possíveis, na ordem em que devem ser oferecidas. */
  function nextPunches(entry, isToday) {
    if (!isToday) return [];
    const st = status(entry, true);
    if (st === STATUS.NONE) return ['clockIn'];
    if (st === STATUS.ON_BREAK) return ['breakEnd'];
    if (st === STATUS.WORKING) return entry.breakEnd ? ['clockOut'] : ['breakStart', 'clockOut'];
    return [];
  }

  BH.calc = Object.freeze({
    status, workedMinutes, expectedMinutes, dayResult, periodRows, totals,
    accumulatedBalance, openPastEntries, nextPunches, isOffDay,
  });
})(window.BH = window.BH || {});
