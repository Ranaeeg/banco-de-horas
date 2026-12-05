/* Ponte entre os dados e o cálculo compartilhado: carrega registros/feriados e aplica shared/calc. */
import * as calc from '../../../shared/calc.js';

export function createLedger({ repos }) {
  const holidayMap = () => new Map(repos.holidays.list().map((h) => [h.date, h.name]));

  const accumulated = (user, upTo, today, holidays = holidayMap()) =>
    calc.accumulatedBalance(user, repos.entries.listByUser(user.id), upTo, today, holidays);

  return Object.freeze({ holidayMap, accumulated });
}
