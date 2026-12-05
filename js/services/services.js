/* Casos de uso: validam, aplicam as regras e persistem. As telas só falam com esta camada e com store (leitura). */
(function (BH) {
  'use strict';

  const { C, MSG, time, calc, validation, store, auth } = BH;

  // ---------- Usuários ----------
  function newUserDefaults() {
    return {
      name: '', email: '', jobTitle: '', department: '',
      dailyMinutes: C.DEFAULT_DAILY_MINUTES,
      startDate: time.todayISO(),
      initialBalanceMinutes: 0,
      access: C.ACCESS.USER,
      createdAt: new Date().toISOString(),
    };
  }

  /** @returns {Promise<{errors: string[], user?: object}>} */
  async function saveUser(existing, fields) {
    const { password = '', ...rest } = fields;
    const candidate = { ...(existing || newUserDefaults()), ...rest };
    const errors = validation.validateUser(candidate, store.getUsers(), { password, requirePassword: !existing });
    if (errors.length) return { errors };
    const toSave = password ? await auth.withPassword(candidate, password) : candidate;
    return { errors: [], user: store.saveUser(toSave) };
  }

  function deleteUser(target, actor) {
    if (target.id === actor.id) return [MSG.cannotDeleteSelf];
    const admins = store.getUsers().filter((u) => u.access === C.ACCESS.ADMIN);
    if (target.access === C.ACCESS.ADMIN && admins.length <= 1) return [MSG.lastAdmin];
    store.deleteUser(target.id);
    return [];
  }

  // ---------- Registros de ponto ----------
  function blankEntry(userId, date) {
    return {
      userId, date, dayType: C.DAY_TYPES.WORK,
      clockIn: null, breakStart: null, breakEnd: null, clockOut: null, activities: '',
    };
  }

  const normalizeTimes = (entry) => C.PUNCH_FIELDS.reduce(
    (acc, f) => ({ ...acc, [f]: entry[f] ? entry[f] : null }), entry,
  );

  /** @returns {{errors: string[], entry?: object}} */
  function saveEntry(entry, now = new Date()) {
    const normalized = normalizeTimes({ ...entry, activities: (entry.activities || '').trim() });
    const errors = validation.validateEntry(normalized, time.todayISO(now));
    if (errors.length) return { errors };
    return { errors: [], entry: store.saveEntry(normalized) };
  }

  /** Batida em tempo real: grava o horário atual no próximo campo da jornada de hoje. */
  function punch(userId, field, now = new Date()) {
    const today = time.todayISO(now);
    const current = store.getEntry(userId, today) || blankEntry(userId, today);
    if (!calc.nextPunches(current, true).includes(field)) return { errors: [MSG.punchNotAllowed] };

    const candidate = { ...current, [field]: time.nowHHMM(now) };
    const result = saveEntry(candidate, now);
    // A causa mais comum de erro aqui são duas batidas no mesmo minuto.
    return result.errors.length ? { errors: [MSG.punchTooSoon] } : result;
  }

  function saveActivities(userId, date, text, now = new Date()) {
    const current = store.getEntry(userId, date) || blankEntry(userId, date);
    return saveEntry({ ...current, activities: text }, now);
  }

  BH.services = Object.freeze({ newUserDefaults, saveUser, deleteUser, blankEntry, saveEntry, punch, saveActivities });
})(window.BH = window.BH || {});
