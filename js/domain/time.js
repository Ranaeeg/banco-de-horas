/* Utilitários puros de data e hora. Datas em ISO local (AAAA-MM-DD), horários em HH:MM. */
(function (BH) {
  'use strict';

  const MINUTES_PER_HOUR = 60;
  const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
  const DURATION_RE = /^\s*([+-])?\s*(\d{1,4}):([0-5]\d)\s*$/;
  const WEEKDAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
    'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  const pad = (n) => String(n).padStart(2, '0');

  const isTime = (v) => typeof v === 'string' && TIME_RE.test(v);

  function toMinutes(v) {
    if (!isTime(v)) return null;
    const [h, m] = v.split(':').map(Number);
    return h * MINUTES_PER_HOUR + m;
  }

  const fromMinutes = (min) => `${pad(Math.floor(min / MINUTES_PER_HOUR))}:${pad(min % MINUTES_PER_HOUR)}`;

  /** 485 -> "8h05"; com signed=true -> "+8h05" / "-0h30". */
  function formatDuration(min, signed = false) {
    const rounded = Math.round(min);
    const sign = rounded < 0 ? '-' : (signed && rounded > 0 ? '+' : '');
    const abs = Math.abs(rounded);
    return `${sign}${Math.floor(abs / MINUTES_PER_HOUR)}h${pad(abs % MINUTES_PER_HOUR)}`;
  }

  /** "+02:30" -> 150, "-1:00" -> -60, inválido -> null. */
  function parseDuration(text) {
    const m = DURATION_RE.exec(text || '');
    if (!m) return null;
    const value = Number(m[2]) * MINUTES_PER_HOUR + Number(m[3]);
    return m[1] === '-' ? -value : value;
  }

  /** -150 -> "-02:30" (formato aceito por parseDuration). */
  function durationToInput(min) {
    const sign = min < 0 ? '-' : '+';
    return `${sign}${fromMinutes(Math.abs(min))}`;
  }

  function parseISO(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  const toISO = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

  const isISODate = (v) => typeof v === 'string' && ISO_RE.test(v) && toISO(parseISO(v)) === v;

  const todayISO = (now = new Date()) => toISO(now);
  const nowMinutes = (now = new Date()) => now.getHours() * MINUTES_PER_HOUR + now.getMinutes();
  const nowHHMM = (now = new Date()) => fromMinutes(nowMinutes(now));

  function addDays(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }

  const weekday = (iso) => parseISO(iso).getDay();

  /** Semana de segunda a domingo. */
  function startOfWeek(iso) {
    const wd = weekday(iso);
    return addDays(iso, wd === 0 ? -6 : 1 - wd);
  }

  const endOfWeek = (iso) => addDays(startOfWeek(iso), 6);
  const startOfMonth = (iso) => `${iso.slice(0, 8)}01`;

  function endOfMonth(iso) {
    const d = parseISO(iso);
    return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  }

  function eachDay(from, to) {
    const days = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    return days;
  }

  function formatDateBR(iso) {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  const weekdayName = (iso) => WEEKDAY_NAMES[weekday(iso)];

  function monthLabel(iso) {
    const d = parseISO(iso);
    return `${MONTH_NAMES[d.getMonth()]} de ${d.getFullYear()}`;
  }

  BH.time = Object.freeze({
    pad, isTime, toMinutes, fromMinutes, formatDuration, parseDuration, durationToInput,
    parseISO, toISO, isISODate, todayISO, nowMinutes, nowHHMM, addDays, weekday,
    startOfWeek, endOfWeek, startOfMonth, endOfMonth, eachDay, formatDateBR, weekdayName, monthLabel,
  });
})(window.BH = window.BH || {});
