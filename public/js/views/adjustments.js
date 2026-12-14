/*
 * Solicitações de ajuste. Colaborador: acompanha e cancela os próprios pedidos (o pedido é feito em Ponto).
 * Administrador: analisa os pedidos de todos, comparando o registro atual com o proposto, e aprova ou rejeita.
 */
import { returnsText } from '/shared/calc.js';
import { C, MSG } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { api } from '../api.js';
import * as ui from '../ui/ui.js';

const { esc } = ui;
const { ADJUSTMENT_STATUS } = C;
const STATUS_FILTERS = Object.freeze({ '': 'Todas', ...C.ADJUSTMENT_STATUS_LABELS });

function snapshotRow(label, s) {
  const cell = (v) => (v ? esc(v) : '<span class="muted">—</span>');
  if (!s) return `<tr><th scope="row">${label}</th><td colspan="5" class="muted">sem registro</td></tr>`;
  if (s.dayType === C.DAY_TYPES.OFF)
    return `<tr><th scope="row">${label}</th><td colspan="5">${esc(C.DAY_TYPE_LABELS.off)}</td></tr>`;
  return `<tr><th scope="row">${label}</th>${C.PUNCH_FIELDS.map((f) => `<td data-label="${esc(C.PUNCH_LABELS[f])}">${cell(s[f])}</td>`).join('')}<td data-label="Retornos">${cell(returnsText(s))}</td></tr>`;
}

function cardTemplate(a, isAdmin) {
  const pending = a.status === ADJUSTMENT_STATUS.PENDING;
  const review = pending
    ? ''
    : `<p class="hint">${esc(C.ADJUSTMENT_STATUS_LABELS[a.status])} por ${esc(a.reviewerName || '—')} em
        ${esc(time.formatDateTimeBR(a.reviewedAt))}${a.reviewNote ? `: “${esc(a.reviewNote)}”` : ''}</p>`;
  const actions = pending
    ? isAdmin
      ? `<button class="btn primary small" type="button" data-approve="${esc(a.id)}">Aprovar</button>
         <button class="btn danger small" type="button" data-reject="${esc(a.id)}">Rejeitar</button>`
      : `<button class="btn ghost small" type="button" data-cancel="${esc(a.id)}">Cancelar solicitação</button>`
    : '';
  return `
    <article class="card adjustment" data-adjustment="${esc(a.id)}">
      <div class="card-head">
        <h2>${isAdmin ? `${esc(a.userName)} · ` : ''}${time.weekdayName(a.date)}, ${time.formatDateBR(a.date)}</h2>
        <span class="badge adj-${esc(a.status)}">${esc(C.ADJUSTMENT_STATUS_LABELS[a.status])}</span>
      </div>
      <p><strong>Motivo:</strong> ${esc(a.reason)}</p>
      <p class="muted">Enviada em ${esc(time.formatDateTimeBR(a.createdAt))}</p>
      <table class="table compare">
        <thead><tr><th></th>${C.PUNCH_FIELDS.map((f) => `<th>${esc(C.PUNCH_LABELS[f])}</th>`).join('')}<th>Retornos</th></tr></thead>
        <tbody>${snapshotRow('Atual', a.current)}${snapshotRow('Proposto', a.proposed)}</tbody>
      </table>
      ${a.proposed.activities ? `<p><strong>Atividades:</strong> ${esc(a.proposed.activities)}</p>` : ''}
      ${review}
      ${actions ? `<div class="actions">${actions}</div>` : ''}
    </article>`;
}

function listTemplate(list, isAdmin) {
  if (!list.length) {
    return ui.emptyTemplate(
      isAdmin ? 'Nenhuma solicitação com este filtro.' : 'Você ainda não enviou solicitações de ajuste.',
    );
  }
  return list.map((a) => cardTemplate(a, isAdmin)).join('');
}

export async function render(root, ctx) {
  const { isAdmin } = ctx;
  let status = isAdmin ? ADJUSTMENT_STATUS.PENDING : '';
  let adjustments = [];

  root.innerHTML = `
    <header class="page-head">
      <div><h1>Solicitações de ajuste</h1><p class="muted">${
        isAdmin
          ? 'Compare o registro atual com o proposto e aprove ou rejeite.'
          : 'Para pedir a correção de um dia, use <a href="#/ponto">Ponto</a>. Acompanhe aqui a análise.'
      }</p></div>
      <label class="inline">Situação <select id="status-filter">${ui.options(STATUS_FILTERS, status)}</select></label>
    </header>
    <div data-list></div>`;

  const listHost = root.querySelector('[data-list]');
  const drawList = () =>
    ui.load(
      listHost,
      () => api.listAdjustments({ status }),
      (data) => {
        adjustments = data.adjustments;
        listHost.innerHTML = listTemplate(adjustments, isAdmin);
      },
    );

  async function act(button, action) {
    button.disabled = true;
    try {
      await action();
      await drawList();
    } finally {
      button.disabled = false;
    }
  }

  root.querySelector('#status-filter').addEventListener('change', (ev) => {
    status = ev.target.value;
    drawList();
  });

  listHost.addEventListener('click', (ev) => {
    const approve = ev.target.closest('[data-approve]');
    const reject = ev.target.closest('[data-reject]');
    const cancel = ev.target.closest('[data-cancel]');
    if (approve) {
      const a = adjustments.find((x) => x.id === approve.dataset.approve);
      ui.guard(async () => {
        const question = MSG.confirmApprove(a.userName, time.formatDateBR(a.date));
        if (!(await ui.confirm(question, { confirmLabel: 'Aprovar' }))) return;
        await act(approve, () => api.approveAdjustment(approve.dataset.approve));
        ui.toast(MSG.adjustmentApproved);
      });
    }
    if (reject) {
      ui.guard(async () => {
        const note = await ui.prompt('Motivo da rejeição (o colaborador verá esta resposta):', {
          confirmLabel: 'Rejeitar',
          danger: true,
        });
        if (note === null) return;
        await act(reject, () => api.rejectAdjustment(reject.dataset.reject, note));
        ui.toast(MSG.adjustmentRejected);
      });
    }
    if (cancel) ui.guard(() => act(cancel, () => api.cancelAdjustment(cancel.dataset.cancel)));
  });

  await drawList();
}
