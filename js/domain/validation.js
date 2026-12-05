/* Validações de domínio. Retornam listas de mensagens; lista vazia = válido. */
(function (BH) {
  'use strict';

  const { C, MSG, time } = BH;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const label = (field) => C.PUNCH_LABELS[field];

  function validateEntry(entry, todayIso) {
    if (!time.isISODate(entry.date)) return [MSG.invalidDate];

    const errors = [];
    if (!Object.values(C.DAY_TYPES).includes(entry.dayType)) errors.push(MSG.invalidDayType);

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
    return errors;
  }

  /**
   * @param candidate usuário já mesclado com os dados do formulário
   * @param users todos os usuários atuais (para unicidade de e-mail e regra do último admin)
   * @param opts.password senha nova (opcional) e opts.requirePassword
   */
  function validateUser(candidate, users, { password = '', requirePassword = false } = {}) {
    const errors = [];
    if ((candidate.name || '').trim().length < C.MIN_NAME_LENGTH) errors.push(MSG.nameRequired);

    const email = (candidate.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) errors.push(MSG.emailInvalid);
    else if (users.some((u) => u.id !== candidate.id && u.email.toLowerCase() === email)) errors.push(MSG.emailTaken);

    if ((requirePassword || password) && password.length < C.MIN_PASSWORD_LENGTH) {
      errors.push(MSG.passwordShort(C.MIN_PASSWORD_LENGTH));
    }
    if (!(candidate.jobTitle || '').trim()) errors.push(MSG.jobTitleRequired);

    const daily = candidate.dailyMinutes;
    if (!Number.isInteger(daily) || daily <= 0 || daily > C.MAX_DAILY_MINUTES) errors.push(MSG.dailyInvalid);
    if (!time.isISODate(candidate.startDate)) errors.push(MSG.startDateInvalid);
    if (!Number.isInteger(candidate.initialBalanceMinutes)) errors.push(MSG.initialBalanceInvalid);
    if (!Object.values(C.ACCESS).includes(candidate.access)) errors.push(MSG.accessInvalid);

    const otherAdmins = users.filter((u) => u.id !== candidate.id && u.access === C.ACCESS.ADMIN);
    if (candidate.access !== C.ACCESS.ADMIN && otherAdmins.length === 0) errors.push(MSG.lastAdmin);
    return errors;
  }

  BH.validation = Object.freeze({ validateEntry, validateUser });
})(window.BH = window.BH || {});
