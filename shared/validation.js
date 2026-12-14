/* Validações de domínio. Retornam listas de mensagens; lista vazia = válido. O servidor sempre as executa. */
import { C, MSG } from './constants.js';
import * as time from './time.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const label = (field) => C.PUNCH_LABELS[field];
const textLength = (v) => (typeof v === 'string' ? v.length : 0);

/** Retornos: depois da saída, em ordem, sem sobreposição; só o último pode ficar aberto ou virar a noite. */
function validateReturns(entry) {
  const list = entry.returns || [];
  if (!list.length) return [];
  if (!entry.clockOut) return [MSG.returnNeedsClockOut];
  if (list.length > C.MAX_RETURNS) return [MSG.tooManyReturns(C.MAX_RETURNS)];

  const errors = [];
  let previousEnd = time.toMinutes(entry.clockOut);
  list.forEach((r, i) => {
    const n = i + 1;
    const last = n === list.length;
    const start = time.toMinutes(r.start);
    const end = time.toMinutes(r.end);
    if (start === null || (r.end && end === null)) return errors.push(MSG.returnInvalid(n));
    if (start <= previousEnd) errors.push(MSG.returnOverlap(n));
    if (end === null) {
      if (!last) errors.push(MSG.returnOpen(n));
    } else if (end <= start) {
      if (end === start || end + 24 * 60 - start > C.MAX_OVERNIGHT_RETURN_MINUTES) errors.push(MSG.returnOrder(n));
      else if (!last) errors.push(MSG.returnOvernightLast(n));
    }
    previousEnd = end === null ? start : end;
    return undefined;
  });
  return errors;
}

export function validateEntry(entry, todayIso) {
  if (!time.isISODate(entry.date)) return [MSG.invalidDate];

  const errors = [];
  if (!Object.values(C.DAY_TYPES).includes(entry.dayType)) errors.push(MSG.invalidDayType);
  if (textLength(entry.activities) > C.MAX_TEXT_LENGTH) errors.push(MSG.textTooLong(C.MAX_TEXT_LENGTH));

  const present = C.PUNCH_FIELDS.filter((f) => entry[f]);
  const malformed = present.filter((f) => !time.isTime(entry[f]));
  if (malformed.length) return [...errors, MSG.invalidTime(malformed.map(label))];

  if (present.length && entry.date > todayIso) errors.push(MSG.futureTimes);
  if ((entry.breakStart || entry.breakEnd || entry.clockOut) && !entry.clockIn) errors.push(MSG.needClockIn);
  if (entry.breakEnd && !entry.breakStart) errors.push(MSG.needBreakStart);
  if (entry.breakStart && entry.clockOut && !entry.breakEnd) errors.push(MSG.needBreakEnd);

  // Horários presentes devem ser estritamente crescentes: entrada < intervalo < saída.
  present.slice(1).forEach((field, i) => {
    const prev = present[i];
    if (time.toMinutes(entry[field]) <= time.toMinutes(entry[prev])) {
      errors.push(MSG.order(`${label(field)} (${entry[field]})`, `${label(prev)} (${entry[prev]})`));
    }
  });
  return [...errors, ...validateReturns(entry)];
}

const isValidWorkdays = (days) =>
  Array.isArray(days) &&
  days.length > 0 &&
  new Set(days).size === days.length &&
  days.every((d) => C.WEEKDAYS.includes(d));

/**
 * @param candidate usuário já mesclado com os dados do formulário
 * @param users todos os usuários atuais (para unicidade de e-mail e regra do último admin)
 * @param opts.password senha nova (opcional) e opts.requirePassword
 */
export function validateUser(candidate, users, { password = '', requirePassword = false } = {}) {
  const errors = [];
  if ((candidate.name || '').trim().length < C.MIN_NAME_LENGTH) errors.push(MSG.nameRequired);

  const email = (candidate.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) errors.push(MSG.emailInvalid);
  else if (users.some((u) => u.id !== candidate.id && u.email.toLowerCase() === email)) errors.push(MSG.emailTaken);

  if ((requirePassword || password) && String(password).length < C.MIN_PASSWORD_LENGTH) {
    errors.push(MSG.passwordShort(C.MIN_PASSWORD_LENGTH));
  }
  if (!(candidate.jobTitle || '').trim()) errors.push(MSG.jobTitleRequired);

  const daily = candidate.dailyMinutes;
  if (!Number.isInteger(daily) || daily <= 0 || daily > C.MAX_DAILY_MINUTES) errors.push(MSG.dailyInvalid);
  if (!time.isISODate(candidate.startDate)) errors.push(MSG.startDateInvalid);
  if (!Number.isInteger(candidate.initialBalanceMinutes)) errors.push(MSG.initialBalanceInvalid);
  if (!Object.values(C.ACCESS).includes(candidate.access)) errors.push(MSG.accessInvalid);
  if (!isValidWorkdays(candidate.workdays)) errors.push(MSG.workdaysInvalid);

  const otherAdmins = users.filter((u) => u.id !== candidate.id && u.access === C.ACCESS.ADMIN);
  if (candidate.access !== C.ACCESS.ADMIN && otherAdmins.length === 0) errors.push(MSG.lastAdmin);
  return errors;
}

export function validateHoliday(holiday, existing) {
  const errors = [];
  if (!time.isISODate(holiday.date)) errors.push(MSG.invalidDate);
  else if (existing.some((h) => h.date === holiday.date)) errors.push(MSG.holidayTaken);
  if (!(holiday.name || '').trim()) errors.push(MSG.holidayNameRequired);
  if (!Object.values(C.HOLIDAY_SCOPES).includes(holiday.scope)) errors.push(MSG.holidayScopeInvalid);
  return errors;
}

/** Motivo de uma solicitação de ajuste ou de uma rejeição. */
export function validateReason(reason, message = MSG.reasonRequired(C.MIN_REASON_LENGTH)) {
  const text = (reason || '').trim();
  if (text.length < C.MIN_REASON_LENGTH) return [message];
  if (text.length > C.MAX_TEXT_LENGTH) return [MSG.textTooLong(C.MAX_TEXT_LENGTH)];
  return [];
}
