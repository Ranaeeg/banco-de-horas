/*
 * Utilitários puros de data e hora. Datas em ISO local (AAAA-MM-DD), horários em HH:MM.
 * Módulo compartilhado: importado pelo servidor (Node) e pelo navegador (/shared/time.js).
 */

const MINUTES_PER_HOUR = 60;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const DURATION_RE = /^\s*([+-])?\s*(\d{1,4}):([0-5]\d)\s*$/;
export const WEEKDAY_NAMES = Object.freeze(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);
const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export const pad = (n) => String(n).padStart(2, '0');

export const isTime = (v) => typeof v === 'string' && TIME_RE.test(v);

export function toMinutes(v) {
  if (!isTime(v)) return null;
  const [h, m] = v.split(':').map(Number);
  return h * MINUTES_PER_HOUR + m;
}

export const fromMinutes = (min) => `${pad(Math.floor(min / MINUTES_PER_HOUR))}:${pad(min % MINUTES_PER_HOUR)}`;

/** 485 -> "8h05"; com signed=true -> "+8h05" / "-0h30". */
export function formatDuration(min, signed = false) {
  const rounded = Math.round(min);
  const sign = rounded < 0 ? '-' : signed && rounded > 0 ? '+' : '';
  const abs = Math.abs(rounded);
  return `${sign}${Math.floor(abs / MINUTES_PER_HOUR)}h${pad(abs % MINUTES_PER_HOUR)}`;
}

/** "+02:30" -> 150, "-1:00" -> -60, inválido -> null. */
export function parseDuration(text) {
  const m = DURATION_RE.exec(text || '');
  if (!m) return null;
  const value = Number(m[2]) * MINUTES_PER_HOUR + Number(m[3]);
  return m[1] === '-' ? -value : value;
}

/** -150 -> "-02:30" (formato aceito por parseDuration). */
export function durationToInput(min) {
  const sign = min < 0 ? '-' : '+';
  return `${sign}${fromMinutes(Math.abs(min))}`;
}

export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const toISO = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const isISODate = (v) => typeof v === 'string' && ISO_RE.test(v) && toISO(parseISO(v)) === v;

export const todayISO = (now = new Date()) => toISO(now);
export const nowMinutes = (now = new Date()) => now.getHours() * MINUTES_PER_HOUR + now.getMinutes();
export const nowHHMM = (now = new Date()) => fromMinutes(nowMinutes(now));

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export const weekday = (iso) => parseISO(iso).getDay();

/** Semana de segunda a domingo. */
export function startOfWeek(iso) {
  const wd = weekday(iso);
  return addDays(iso, wd === 0 ? -6 : 1 - wd);
}

export const endOfWeek = (iso) => addDays(startOfWeek(iso), 6);
export const startOfMonth = (iso) => `${iso.slice(0, 8)}01`;

export function endOfMonth(iso) {
  const d = parseISO(iso);
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function eachDay(from, to) {
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

export function formatDateBR(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export const weekdayName = (iso) => WEEKDAY_NAMES[weekday(iso)];

export function monthLabel(iso) {
  const d = parseISO(iso);
  return `${MONTH_NAMES[d.getMonth()]} de ${d.getFullYear()}`;
}

/** Data e hora legíveis (dd/mm/aaaa hh:mm) de um instante ISO completo, no fuso local. */
export function formatDateTimeBR(isoInstant) {
  const d = new Date(isoInstant);
  return `${formatDateBR(toISO(d))} ${nowHHMM(d)}`;
}
