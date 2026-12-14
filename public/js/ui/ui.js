/* Primitivas de interface reutilizadas por todas as telas, incluindo os estados carregando, vazio e erro. */
import { returnsText } from '/shared/calc.js';
import { C, MSG } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { ApiError } from '../api.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

export const balanceClass = (min) => (min > 0 ? 'pos' : min < 0 ? 'neg' : 'zero');
export const balance = (min) => `<span class="balance ${balanceClass(min)}">${time.formatDuration(min, true)}</span>`;
export const timeOrDash = (v) => (v ? esc(v) : '<span class="muted">--:--</span>');

/** Linha discreta com os retornos ao trabalho, para acompanhar o horário de saída nas tabelas. */
export const returnsNote = (entry) => {
  const text = returnsText(entry);
  return text ? `<small class="returns-note muted">Retorno ${esc(text)}</small>` : '';
};

export function toast(message, type = 'success') {
  const host = document.getElementById('toasts');
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.setAttribute('role', type === 'error' ? 'alert' : 'status');
  node.textContent = message;
  host.appendChild(node);
  setTimeout(() => node.remove(), C.TOAST_MS);
}

/**
 * Abre um <dialog> de formulário e resolve com o botão usado. Resolve direto no envio do formulário/Esc em
 * vez do evento "close", que nem todo motor dispara de forma confiável.
 */
function runDialog(dialog, { message, confirmLabel, danger, focus }) {
  dialog.querySelector('[data-message]').textContent = message;
  const ok = dialog.querySelector('[data-ok]');
  ok.textContent = confirmLabel;
  ok.className = danger ? 'btn danger' : 'btn primary';
  const form = dialog.querySelector('form');
  return new Promise((resolve) => {
    function done(result) {
      form.removeEventListener('submit', onSubmit);
      dialog.removeEventListener('cancel', onCancel);
      dialog.close();
      resolve(result);
    }
    function onSubmit(ev) {
      ev.preventDefault();
      done(Boolean(ev.submitter) && ev.submitter.value === 'ok');
    }
    function onCancel(ev) {
      ev.preventDefault();
      done(false);
    }
    form.addEventListener('submit', onSubmit);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
    (focus || ok).focus();
  });
}

/** Diálogo de confirmação acessível. Resolve true/false. */
export function confirm(message, { confirmLabel = 'Confirmar', danger = false } = {}) {
  return runDialog(document.getElementById('confirm-dialog'), { message, confirmLabel, danger });
}

/** Diálogo que pede um texto (ex.: motivo da rejeição). Resolve com o texto ou null se cancelado. */
export async function prompt(message, { confirmLabel = 'Confirmar', danger = false } = {}) {
  const dialog = document.getElementById('prompt-dialog');
  const input = dialog.querySelector('[data-input]');
  input.value = '';
  const ok = await runDialog(dialog, { message, confirmLabel, danger, focus: input });
  return ok ? input.value.trim() : null;
}

/** Mostra a lista de erros de validação dentro do formulário (ou limpa, se vazia). */
export function showErrors(form, errors) {
  const box = form.querySelector('.form-errors');
  box.hidden = !errors.length;
  box.innerHTML = errors.length ? `<ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
  if (errors.length) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

export const errorBox = () => '<div class="form-errors" role="alert" hidden></div>';

/** Valores de texto do formulário, já sem espaços nas pontas. */
export const formValues = (form) =>
  Object.fromEntries(Array.from(new FormData(form).entries(), ([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));

export const options = (map, selected) =>
  Object.entries(map)
    .map(
      ([value, text]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(text)}</option>`,
    )
    .join('');

export function statusBadge(st) {
  return `<span class="badge status-${esc(st)}">${esc(C.STATUS_LABELS[st])}</span>`;
}

const messageOf = (err) => (err instanceof ApiError ? err.errors.join(' ') : err.message || String(err));

/**
 * Executa uma ação da tela mostrando a falha como aviso. Sessão expirada (401) já leva ao login pelo app.
 * Erros que não vêm da API são mostrados e relançados, para não sumirem.
 */
export async function guard(action) {
  try {
    return await action();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return undefined;
    toast(messageOf(err), 'error');
    if (!(err instanceof ApiError)) throw err;
    return undefined;
  }
}

const FORM_ERROR_STATUSES = Object.freeze([400, 409, 429]);

/**
 * Envio de formulário: desabilita o botão enquanto espera (estado "salvando") e mostra os erros de
 * validação devolvidos pelo servidor dentro do próprio formulário.
 * @param opts.formErrorStatuses status HTTP cujos erros pertencem ao formulário (o login inclui o 401)
 * @returns o resultado de action, ou undefined se o servidor recusou
 */
export async function submit(form, action, { formErrorStatuses = FORM_ERROR_STATUSES } = {}) {
  const buttons = form.querySelectorAll('button');
  buttons.forEach((b) => {
    b.disabled = true;
  });
  form.setAttribute('aria-busy', 'true');
  try {
    const result = await action();
    showErrors(form, []);
    return result;
  } catch (err) {
    if (err instanceof ApiError && formErrorStatuses.includes(err.status)) {
      showErrors(form, err.errors);
      return undefined;
    }
    return guard(() => Promise.reject(err));
  } finally {
    form.removeAttribute('aria-busy');
    buttons.forEach((b) => {
      b.disabled = false;
    });
  }
}

// ---------- Estados de tela: carregando, vazio e erro ----------

export const loadingTemplate = (label = 'Carregando...') =>
  `<div class="state loading" role="status"><span class="spinner" aria-hidden="true"></span>${esc(label)}</div>`;

export const emptyTemplate = (message) => `<p class="state empty muted">${esc(message)}</p>`;

const errorTemplate = (err) => `
  <div class="state error alert error" role="alert">
    <p><strong>${esc(MSG.loadFailed)}</strong> ${esc(messageOf(err))}</p>
    <button class="btn small secondary" type="button" data-retry>Tentar novamente</button>
  </div>`;

/**
 * Carrega dados para uma região da tela mostrando "carregando", depois o conteúdo ou o erro com
 * "Tentar novamente". @returns os dados carregados, ou undefined em caso de erro
 */
export async function load(host, loader, draw, { label } = {}) {
  host.innerHTML = loadingTemplate(label);
  host.setAttribute('aria-busy', 'true');
  try {
    const data = await loader();
    host.removeAttribute('aria-busy');
    draw(data);
    return data;
  } catch (err) {
    host.removeAttribute('aria-busy');
    if (err instanceof ApiError && err.status === 401) return undefined;
    if (!(err instanceof ApiError)) throw err;
    host.innerHTML = errorTemplate(err);
    host.querySelector('[data-retry]').addEventListener('click', () => load(host, loader, draw, { label }));
    return undefined;
  }
}

/** Ordena usuários por nome, para seletores e listas. */
export const byName = (a, b) => a.name.localeCompare(b.name);

/** Mapa id -> nome para <select>. */
export const userOptions = (users) =>
  Object.fromEntries(
    users
      .slice()
      .sort(byName)
      .map((u) => [u.id, u.name]),
  );
