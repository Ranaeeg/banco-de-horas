/*
 * Camada de dados do navegador: única parte da interface que fala com o servidor (substitui o antigo
 * storage.js/localStorage). O servidor é a autoridade: valida, calcula saldos e devolve as mensagens.
 */
import { MSG } from '/shared/constants.js';

export const UNAUTHORIZED_EVENT = 'bh:unauthorized';

export class ApiError extends Error {
  constructor(status, errors) {
    super(errors.join(' '));
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

const enc = encodeURIComponent;
const query = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

async function send(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, [MSG.networkError]);
  }
  if (res.ok) return res;
  const data = await res.json().catch(() => null);
  const err = new ApiError(res.status, data && Array.isArray(data.errors) ? data.errors : [MSG.internalError]);
  // Sessão expirada em qualquer tela: a aplicação volta para o login (exceto na própria tentativa de login).
  if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  throw err;
}

async function json(method, path, body) {
  const res = await send(method, path, body);
  return res.status === 204 ? null : res.json();
}

/** Baixa um arquivo gerado pelo servidor (CSV, PDF, backup) com o nome sugerido por ele. */
async function download(path) {
  const res = await send('GET', path);
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = match ? match[1] : 'arquivo';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const userPath = (userId) => `/users/${enc(userId)}`;
const entryPath = (userId, date) => `${userPath(userId)}/entries/${enc(date)}`;

export const api = Object.freeze({
  // Autenticação e configuração inicial
  setupStatus: () => json('GET', '/setup'),
  setup: (fields) => json('POST', '/setup', fields),
  login: (email, password) => json('POST', '/auth/login', { email, password }),
  logout: () => json('POST', '/auth/logout', {}),
  me: () => json('GET', '/auth/me'),

  // Início e batida
  dashboard: () => json('GET', '/dashboard'),
  punch: (field) => json('POST', '/punch', { field }),

  // Usuários
  listUsers: () => json('GET', '/users'),
  getUser: (id) => json('GET', userPath(id)),
  createUser: (fields) => json('POST', '/users', fields),
  updateUser: (id, fields) => json('PUT', userPath(id), fields),
  deleteUser: (id) => json('DELETE', userPath(id)),

  // Registros de ponto
  monthEntries: (userId, month) => json('GET', `${userPath(userId)}/entries?${query({ month })}`),
  getDay: (userId, date) => json('GET', entryPath(userId, date)),
  saveEntry: (userId, date, fields) => json('PUT', entryPath(userId, date), fields),
  deleteEntry: (userId, date) => json('DELETE', entryPath(userId, date)),
  saveActivities: (userId, date, activities) => json('PUT', `${entryPath(userId, date)}/activities`, { activities }),
  history: (userId, date) => json('GET', `${entryPath(userId, date)}/history`),

  // Relatórios
  report: (params) => json('GET', `/reports?${query(params)}`),
  downloadReport: (format, params) => download(`/reports/${format}?${query(params)}`),

  // Feriados
  listHolidays: () => json('GET', '/holidays'),
  createHoliday: (fields) => json('POST', '/holidays', fields),
  deleteHoliday: (id) => json('DELETE', `/holidays/${enc(id)}`),

  // Solicitações de ajuste
  listAdjustments: (params = {}) => json('GET', `/adjustments?${query(params)}`),
  requestAdjustment: (fields) => json('POST', '/adjustments', fields),
  approveAdjustment: (id) => json('POST', `/adjustments/${enc(id)}/approve`, {}),
  rejectAdjustment: (id, note) => json('POST', `/adjustments/${enc(id)}/reject`, { note }),
  cancelAdjustment: (id) => json('DELETE', `/adjustments/${enc(id)}`),

  // Backup
  downloadBackup: () => download('/backup'),
  importBackup: (data) => json('POST', '/backup/import', data),
});
