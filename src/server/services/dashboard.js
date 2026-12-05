/* Resumo da tela inicial do próprio usuário: jornada de hoje (ao vivo), saldos e últimos dias. */
import * as calc from '../../../shared/calc.js';
import { C } from '../../../shared/constants.js';
import * as time from '../../../shared/time.js';
import { isAdmin, publicUser } from './policy.js';

export function createDashboardService({ repos, clock, ledger }) {
  function summary(actor) {
    const now = clock.now();
    const today = time.todayISO(now);
    const nowMin = time.nowMinutes(now);
    const user = repos.users.findById(actor.id);
    const entries = repos.entries.listByUser(user.id);
    const holidays = ledger.holidayMap();
    const entry = entries.find((e) => e.date === today) || null;
    const rows = (from, to, minute) => calc.periodRows(user, entries, from, to, today, minute, holidays);
    return {
      serverTime: now.toISOString(),
      today,
      user: publicUser(user),
      entry,
      day: calc.dayResult(user, today, entry, today, nowMin, holidays),
      nextPunches: calc.isOffDay(entry) ? [] : calc.nextPunches(entry, true),
      accumulated: calc.accumulatedBalance(user, entries, today, today, holidays),
      week: calc.totals(rows(time.startOfWeek(today), today, nowMin)),
      month: calc.totals(rows(time.startOfMonth(today), today, nowMin)),
      openPast: calc.openPastEntries(entries, today).map((e) => e.date),
      recent: rows(time.addDays(today, -C.RECENT_DAYS), time.addDays(today, -1), null)
        .filter((r) => !r.beforeStart && (r.entry || r.expected > 0))
        .reverse(),
      pendingAdjustments: isAdmin(user) ? repos.adjustments.countPending() : 0,
    };
  }

  return Object.freeze({ summary });
}
