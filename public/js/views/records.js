/*
 * Registro de ponto: lista mensal e formulário de um dia.
 * Administrador: lançamento/edição manual direto. Colaborador: solicitação de ajuste (o administrador aprova).
 */
import { returnsOf, returnsText, workedMinutes } from '/shared/calc.js';
import { C, MSG } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { api } from '../api.js';
import * as ui from '../ui/ui.js';

const { esc } = ui;

const returnRow = (r = {}) => `
  <div class="return-row">
    <label>Retorno<input type="time" data-return="start" value="${esc(r.start)}"></label>
    <label>Saída do retorno<input type="time" data-return="end" value="${esc(r.end)}"></label>
    <button class="btn ghost small" type="button" data-action="remove-return">Remover</button>
  </div>`;

function formTemplate(isAdmin) {
  const timeInputs = C.PUNCH_FIELDS.map(
    (f) => `
      <label>${esc(C.PUNCH_LABELS[f])}<input type="time" name="${f}"></label>`,
  ).join('');
  const reason = isAdmin
    ? ''
    : `<label>Motivo do ajuste
        <textarea name="reason" rows="2" required placeholder="Ex.: esqueci de registrar a saída"></textarea>
      </label>`;
  return `
    <form id="entry-form" class="card" novalidate>
      <div class="card-head"><h2>${isAdmin ? 'Lançamento manual' : 'Solicitar ajuste'}</h2><span class="badge" data-mode></span></div>
      ${isAdmin ? '' : '<p class="hint">Informe como o dia deveria estar. Um administrador analisa e aprova a correção.</p>'}
      <div data-notice></div>
      ${ui.errorBox()}
      <div class="form-grid">
        <label>Data <input type="date" name="date" required></label>
        <label>Tipo do dia <select name="dayType">${ui.options(C.DAY_TYPE_LABELS, C.DAY_TYPES.WORK)}</select></label>
        ${timeInputs}
      </div>
      <fieldset class="returns">
        <legend>Retornos ao trabalho</legend>
        <p class="hint">Voltou depois da saída? Lance cada período aqui; o tempo fora não conta.</p>
        <div data-returns></div>
        <button class="btn secondary small" type="button" data-action="add-return">+ Adicionar período</button>
      </fieldset>
      <p class="hint" data-preview></p>
      <label>Atividades desenvolvidas
        <textarea name="activities" rows="4" placeholder="Tarefas concluídas, projetos, observações, pendências..."></textarea>
      </label>
      ${reason}
      <div class="actions">
        <button class="btn primary" type="submit">${isAdmin ? 'Salvar' : 'Enviar solicitação'}</button>
        <button class="btn ghost" type="button" data-action="new">Novo lançamento</button>
        <button class="btn ghost" type="button" data-action="history" hidden>Histórico</button>
        ${isAdmin ? '<button class="btn danger" type="button" data-action="delete" hidden>Excluir</button>' : ''}
      </div>
    </form>`;
}

function listTemplate(data, isAdmin) {
  if (!data.rows.length) return ui.emptyTemplate('Nenhum registro neste mês.');
  const body = data.rows
    .map((r) => {
      const e = r.entry;
      const brk = e.breakStart
        ? `${esc(e.breakStart)}–${e.breakEnd ? esc(e.breakEnd) : '…'}`
        : '<span class="muted">—</span>';
      return `
        <tr>
          <td data-label="Data"><strong>${time.formatDateBR(r.date)}</strong> <span class="muted">${time.weekdayName(r.date).slice(0, 3)}</span>
            ${e.dayType === C.DAY_TYPES.OFF ? '<span class="badge">Folga</span>' : ''}${r.holiday ? `<span class="badge">${esc(r.holiday)}</span>` : ''}</td>
          <td data-label="Entrada">${ui.timeOrDash(e.clockIn)}</td>
          <td data-label="Intervalo">${brk}</td>
          <td data-label="Saída">${ui.timeOrDash(e.clockOut)}${ui.returnsNote(e)}</td>
          <td data-label="Trabalhado">${time.formatDuration(r.worked)}</td>
          <td data-label="Saldo">${r.pending ? '<span class="muted">em andamento</span>' : ui.balance(r.balance)}</td>
          <td class="row-actions"><button class="btn small ghost" type="button" data-edit="${r.date}"
            aria-label="${isAdmin ? 'Editar' : 'Abrir'} registro de ${time.formatDateBR(r.date)}">${isAdmin ? 'Editar' : 'Abrir'}</button></td>
        </tr>`;
    })
    .join('');
  return `
    <table class="table responsive">
      <thead><tr><th>Data</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Trabalhado</th><th>Saldo</th><th><span class="sr-only">Ações</span></th></tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

function describe(snapshot) {
  if (!snapshot) return '<span class="muted">—</span>';
  if (snapshot.dayType === C.DAY_TYPES.OFF) return esc(C.DAY_TYPE_LABELS.off);
  const t = (v) => v || '--:--';
  const brk = snapshot.breakStart ? ` · intervalo ${t(snapshot.breakStart)}–${t(snapshot.breakEnd)}` : '';
  const back = returnsText(snapshot);
  return esc(`${t(snapshot.clockIn)} às ${t(snapshot.clockOut)}${brk}${back ? ` · retorno ${back}` : ''}`);
}

function historyTemplate(history) {
  if (!history.length) return ui.emptyTemplate('Nenhuma alteração registrada para este dia.');
  return `<ol class="history-list">${history
    .map(
      (h) => `
      <li>
        <strong>${esc(C.AUDIT_ACTION_LABELS[h.action])}</strong> · ${esc(C.AUDIT_SOURCE_LABELS[h.source] || h.source)}
        <div class="muted">${esc(time.formatDateTimeBR(h.createdAt))} por ${esc(h.actorName)}</div>
        <div>Antes: ${describe(h.before)}</div>
        <div>Depois: ${describe(h.after)}</div>
      </li>`,
    )
    .join('')}</ol>`;
}

/** Abre o histórico de um dia; os dados só são buscados quando o diálogo abre. */
function openHistory(userId, date) {
  const dialog = document.getElementById('history-dialog');
  dialog.querySelector('#history-title').textContent = `Histórico de ${time.formatDateBR(date)}`;
  const body = dialog.querySelector('[data-body]');
  dialog.showModal();
  return ui.load(
    body,
    () => api.history(userId, date),
    ({ history }) => {
      body.innerHTML = historyTemplate(history);
    },
  );
}

export async function render(root, ctx) {
  const { me, isAdmin } = ctx;
  const initialDate = time.isISODate(ctx.params.date) ? ctx.params.date : time.todayISO();
  const state = {
    userId: isAdmin && ctx.params.user ? ctx.params.user : me.id,
    month: initialDate.slice(0, 7),
    loadedDate: '',
    currentDate: initialDate,
  };

  // Administrador precisa da lista de colaboradores antes de montar a tela.
  const usersData = isAdmin ? await ui.load(root, api.listUsers, () => {}) : { users: [me] };
  if (!usersData) return;
  const picker = isAdmin
    ? `<label class="inline">Colaborador <select id="user-picker">${ui.options(ui.userOptions(usersData.users), state.userId)}</select></label>`
    : '';

  root.innerHTML = `
    <header class="page-head">
      <div><h1>Registro de ponto</h1><p class="muted">${
        isAdmin
          ? 'Lance ou ajuste horários e o relatório de cada dia.'
          : 'Consulte seus registros e peça a correção de um dia.'
      }</p></div>
      ${picker}
    </header>
    <div class="grid records">
      ${formTemplate(isAdmin)}
      <section class="card">
        <div class="card-head">
          <h2>Registros do mês</h2>
          <label class="inline">Mês <input type="month" id="month-picker" value="${state.month}"></label>
        </div>
        <div data-list></div>
      </section>
    </div>`;

  const form = root.querySelector('#entry-form');
  const listHost = root.querySelector('[data-list]');
  const button = (action) => form.querySelector(`[data-action="${action}"]`);

  const drawList = () =>
    ui.load(
      listHost,
      () => api.monthEntries(state.userId, state.month),
      (data) => {
        listHost.innerHTML = listTemplate(data, isAdmin);
      },
    );

  const returnsHost = form.querySelector('[data-returns]');
  const returnValues = () =>
    Array.from(returnsHost.querySelectorAll('.return-row'), (row) => ({
      start: row.querySelector('[data-return="start"]').value || null,
      end: row.querySelector('[data-return="end"]').value || null,
    })).filter((r) => r.start || r.end);

  function updatePreview() {
    const v = { ...ui.formValues(form), returns: returnValues() };
    const worked = workedMinutes(v, v.date === time.todayISO() ? time.nowMinutes() : null);
    form.querySelector('[data-preview]').textContent = v.clockIn
      ? `Total trabalhado: ${time.formatDuration(worked)}`
      : '';
  }

  function setMode(day) {
    state.loadedDate = day.entry ? day.date : '';
    form.querySelector('[data-mode]').textContent = day.entry ? 'Registro existente' : 'Novo registro';
    if (button('delete')) button('delete').hidden = !day.entry;
    button('history').hidden = !day.entry;
    const notices = [
      day.holiday ? `<div class="alert info">Feriado: ${esc(day.holiday)} (sem jornada prevista).</div>` : '',
      day.pendingAdjustment
        ? `<div class="alert warn">Há uma solicitação de ajuste pendente para este dia (enviada em ${esc(
            time.formatDateTimeBR(day.pendingAdjustment.createdAt),
          )}). <a href="#/ajustes">Ver solicitações</a>.</div>`
        : '',
    ];
    form.querySelector('[data-notice]').innerHTML = notices.join('');
  }

  function fill(day) {
    const e = day.entry || { dayType: C.DAY_TYPES.WORK, activities: '' };
    state.currentDate = day.date;
    form.date.value = day.date;
    form.dayType.value = e.dayType;
    C.PUNCH_FIELDS.forEach((f) => {
      form[f].value = e[f] || '';
    });
    returnsHost.innerHTML = returnsOf(e).map(returnRow).join('');
    form.activities.value = e.activities || '';
    if (form.reason) form.reason.value = '';
    setMode(day);
    ui.showErrors(form, []);
    updatePreview();
  }

  const blankDay = (date) => ({ date, entry: null, holiday: null, pendingAdjustment: null });

  async function loadDate(date) {
    form.setAttribute('aria-busy', 'true');
    try {
      fill(date ? await api.getDay(state.userId, date) : blankDay(''));
    } finally {
      form.removeAttribute('aria-busy');
    }
  }

  // Trocar para uma data que já tem registro exige confirmação, evitando sobrescrever por engano.
  async function onDateChange() {
    const date = form.date.value;
    if (!time.isISODate(date)) return;
    const day = await api.getDay(state.userId, date);
    if (!day.entry || date === state.loadedDate) {
      state.currentDate = date;
      setMode(day);
      updatePreview();
      return;
    }
    if (await ui.confirm(MSG.confirmOpenExisting(time.formatDateBR(date)), { confirmLabel: 'Abrir registro' })) {
      fill(day);
      return;
    }
    form.date.value = state.currentDate;
  }

  const formEntry = () => {
    const v = ui.formValues(form);
    return {
      date: v.date,
      dayType: v.dayType,
      ...Object.fromEntries(C.PUNCH_FIELDS.map((f) => [f, v[f] || null])),
      returns: returnValues(),
      activities: v.activities,
      reason: v.reason,
    };
  };

  async function onSubmitAdmin() {
    const fields = formEntry();
    if (time.isISODate(fields.date) && fields.date !== state.loadedDate) {
      const existing = await api.getDay(state.userId, fields.date);
      const replace =
        !existing.entry ||
        (await ui.confirm(MSG.confirmOverwrite(time.formatDateBR(fields.date)), {
          confirmLabel: 'Substituir',
          danger: true,
        }));
      if (!replace) return;
    }
    // A data inválida também vai ao servidor, que devolve a mensagem de validação.
    const res = await ui.submit(form, () => api.saveEntry(state.userId, fields.date || '-', fields));
    if (!res) return;
    ui.toast(MSG.saved);
    state.month = res.entry.date.slice(0, 7);
    root.querySelector('#month-picker').value = state.month;
    await loadDate(res.entry.date);
    await drawList();
  }

  async function onSubmitRequest() {
    const res = await ui.submit(form, () => api.requestAdjustment(formEntry()));
    if (!res) return;
    ui.toast(MSG.adjustmentRequested);
    await loadDate(res.adjustment.date);
  }

  async function onDelete() {
    if (!state.loadedDate) return;
    const date = state.loadedDate;
    if (!(await ui.confirm(MSG.confirmDeleteEntry(time.formatDateBR(date)), { confirmLabel: 'Excluir', danger: true })))
      return;
    await api.deleteEntry(state.userId, date);
    ui.toast(MSG.deleted);
    fill(blankDay(date));
    await drawList();
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    ui.guard(isAdmin ? onSubmitAdmin : onSubmitRequest);
  });
  form.date.addEventListener('change', () => ui.guard(onDateChange));
  form.addEventListener('input', updatePreview);
  form.addEventListener('click', (ev) => {
    const action = ev.target.closest('[data-action]')?.dataset.action;
    if (action === 'add-return') {
      returnsHost.insertAdjacentHTML('beforeend', returnRow());
      returnsHost.lastElementChild.querySelector('input').focus();
    }
    if (action === 'remove-return') {
      ev.target.closest('.return-row').remove();
      updatePreview();
    }
    if (action === 'delete') ui.guard(onDelete);
    if (action === 'history') ui.guard(() => openHistory(state.userId, state.loadedDate));
    if (action !== 'new') return;
    // Se hoje já tem registro, deixa a data em branco para o usuário escolher outra.
    ui.guard(async () => {
      const today = await api.getDay(state.userId, time.todayISO());
      fill(today.entry ? blankDay('') : today);
      form.date.focus();
    });
  });
  listHost.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-edit]');
    if (!btn) return;
    ui.guard(async () => {
      await loadDate(btn.dataset.edit);
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  root.querySelector('#month-picker').addEventListener('change', (ev) => {
    if (!ev.target.value) return;
    state.month = ev.target.value;
    drawList();
  });
  root.querySelector('#user-picker')?.addEventListener('change', (ev) => {
    state.userId = ev.target.value;
    ui.guard(() => Promise.all([loadDate(state.currentDate), drawList()]));
  });

  await Promise.all([loadDate(initialDate), drawList()]);
}
