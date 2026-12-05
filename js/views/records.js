/* Registro de ponto: lançamento/edição manual e lista mensal de registros. */
(function (BH) {
  'use strict';

  const { C, MSG, time, calc, store, ui, auth, services } = BH;
  const { esc } = ui;
  BH.views = BH.views || {};

  function userPicker(me, selectedId) {
    if (!auth.isAdmin(me)) return '';
    const users = store.getUsers().slice().sort((a, b) => a.name.localeCompare(b.name));
    const opts = Object.fromEntries(users.map((u) => [u.id, u.name]));
    return `<label class="inline">Colaborador <select id="user-picker">${ui.options(opts, selectedId)}</select></label>`;
  }

  function formTemplate() {
    const timeInputs = C.PUNCH_FIELDS.map((f) => `
      <label>${esc(C.PUNCH_LABELS[f])}<input type="time" name="${f}"></label>`).join('');
    return `
      <form id="entry-form" class="card" novalidate>
        <div class="card-head"><h2>Lançamento manual</h2><span class="badge" data-mode></span></div>
        ${ui.errorBox()}
        <div class="form-grid">
          <label>Data <input type="date" name="date" required></label>
          <label>Tipo do dia <select name="dayType">${ui.options(C.DAY_TYPE_LABELS, C.DAY_TYPES.WORK)}</select></label>
          ${timeInputs}
        </div>
        <p class="hint" data-preview></p>
        <label>Atividades desenvolvidas
          <textarea name="activities" rows="5" placeholder="Tarefas concluídas, projetos, observações, pendências..."></textarea>
        </label>
        <div class="actions">
          <button class="btn primary" type="submit">Salvar</button>
          <button class="btn ghost" type="button" data-action="new">Novo lançamento</button>
          <button class="btn danger" type="button" data-action="delete" hidden>Excluir</button>
        </div>
      </form>`;
  }

  function listTemplate(user, month) {
    const today = time.todayISO();
    const from = `${month}-01`;
    const rows = store.getEntries(user.id)
      .filter((e) => e.date >= from && e.date <= time.endOfMonth(from))
      .map((e) => calc.dayResult(user, e.date, e, today, time.nowMinutes()))
      .reverse();
    const body = rows.length ? rows.map((r) => {
      const e = r.entry;
      const brk = e.breakStart ? `${esc(e.breakStart)}–${e.breakEnd ? esc(e.breakEnd) : '…'}` : '<span class="muted">—</span>';
      return `
        <tr>
          <td data-label="Data"><strong>${time.formatDateBR(r.date)}</strong> <span class="muted">${time.weekdayName(r.date).slice(0, 3)}</span>
            ${calc.isOffDay(e) ? '<span class="badge">Folga</span>' : ''}</td>
          <td data-label="Entrada">${ui.timeOrDash(e.clockIn)}</td>
          <td data-label="Intervalo">${brk}</td>
          <td data-label="Saída">${ui.timeOrDash(e.clockOut)}</td>
          <td data-label="Trabalhado">${time.formatDuration(r.worked)}</td>
          <td data-label="Saldo">${r.pending ? '<span class="muted">em andamento</span>' : ui.balance(r.balance)}</td>
          <td class="row-actions"><button class="btn small ghost" data-edit="${r.date}" aria-label="Editar registro de ${time.formatDateBR(r.date)}">Editar</button></td>
        </tr>`;
    }).join('') : '<tr><td colspan="7" class="empty muted">Nenhum registro neste mês.</td></tr>';
    return `
      <table class="table responsive">
        <thead><tr><th>Data</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Trabalhado</th><th>Saldo</th><th><span class="sr-only">Ações</span></th></tr></thead>
        <tbody>${body}</tbody>
      </table>`;
  }

  function render(root, ctx) {
    const { me } = ctx;
    const initialDate = time.isISODate(ctx.params.date) ? ctx.params.date : time.todayISO();
    const state = {
      userId: auth.isAdmin(me) && ctx.params.user ? ctx.params.user : me.id,
      month: initialDate.slice(0, 7),
      loadedId: '',
      currentDate: initialDate,
    };
    const selectedUser = () => store.getUser(state.userId);

    root.innerHTML = `
      <header class="page-head">
        <div><h1>Registro de ponto</h1><p class="muted">Lance ou ajuste horários e o relatório de cada dia.</p></div>
        ${userPicker(me, state.userId)}
      </header>
      <div class="grid records">
        ${formTemplate()}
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

    const drawList = () => { listHost.innerHTML = listTemplate(selectedUser(), state.month); };

    function updatePreview() {
      const v = ui.formValues(form);
      const worked = calc.workedMinutes(v, v.date === time.todayISO() ? time.nowMinutes() : null);
      form.querySelector('[data-preview]').textContent = v.clockIn ? `Total trabalhado: ${time.formatDuration(worked)}` : '';
    }

    function fill(entry, date) {
      const e = entry || services.blankEntry(state.userId, date);
      state.loadedId = entry ? entry.id : '';
      state.currentDate = date;
      form.date.value = date;
      form.dayType.value = e.dayType;
      C.PUNCH_FIELDS.forEach((f) => { form[f].value = e[f] || ''; });
      form.activities.value = e.activities || '';
      form.querySelector('[data-mode]').textContent = entry ? 'Editando registro existente' : 'Novo registro';
      form.querySelector('[data-action="delete"]').hidden = !entry;
      ui.showErrors(form, []);
      updatePreview();
    }

    const loadDate = (date) => fill(store.getEntry(state.userId, date), date);

    // Trocar para uma data que já tem registro exige confirmação, evitando duplicidade acidental.
    async function onDateChange() {
      const date = form.date.value;
      if (!time.isISODate(date)) return;
      const existing = store.getEntry(state.userId, date);
      if (!existing || existing.id === state.loadedId) {
        state.currentDate = date;
        state.loadedId = existing ? existing.id : '';
        form.querySelector('[data-mode]').textContent = existing ? 'Editando registro existente' : 'Novo registro';
        form.querySelector('[data-action="delete"]').hidden = !existing;
        return updatePreview();
      }
      if (await ui.confirm(MSG.confirmOpenExisting(time.formatDateBR(date)), { confirmLabel: 'Abrir registro' })) return fill(existing, date);
      form.date.value = state.currentDate;
      return undefined;
    }

    async function onSubmit() {
      const v = ui.formValues(form);
      const existing = time.isISODate(v.date) ? store.getEntry(state.userId, v.date) : null;
      if (existing && existing.id !== state.loadedId
        && !(await ui.confirm(MSG.confirmOverwrite(time.formatDateBR(v.date)), { confirmLabel: 'Substituir', danger: true }))) return;

      const entry = {
        ...(existing || {}),
        id: existing ? existing.id : undefined,
        userId: state.userId,
        date: v.date,
        dayType: v.dayType,
        ...Object.fromEntries(C.PUNCH_FIELDS.map((f) => [f, v[f]])),
        activities: v.activities,
      };
      const { errors, entry: saved } = services.saveEntry(entry);
      ui.showErrors(form, errors);
      if (errors.length) return;
      ui.toast(MSG.saved);
      state.month = saved.date.slice(0, 7);
      root.querySelector('#month-picker').value = state.month;
      fill(saved, saved.date);
      drawList();
    }

    async function onDelete() {
      if (!state.loadedId) return;
      if (!(await ui.confirm(MSG.confirmDeleteEntry(time.formatDateBR(state.currentDate)), { confirmLabel: 'Excluir', danger: true }))) return;
      store.deleteEntry(state.loadedId);
      ui.toast(MSG.deleted);
      fill(null, state.currentDate);
      drawList();
    }

    form.addEventListener('submit', (ev) => { ev.preventDefault(); ui.guard(onSubmit); });
    form.date.addEventListener('change', () => ui.guard(onDateChange));
    form.addEventListener('input', updatePreview);
    form.addEventListener('click', (ev) => {
      const action = ev.target.closest('[data-action]');
      if (!action) return;
      if (action.dataset.action === 'delete') ui.guard(onDelete);
      if (action.dataset.action !== 'new') return;
      // Se hoje já tem registro, deixa a data em branco para o usuário escolher outra.
      const today = time.todayISO();
      fill(null, store.getEntry(state.userId, today) ? '' : today);
      form.date.focus();
    });
    listHost.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-edit]');
      if (!btn) return;
      loadDate(btn.dataset.edit);
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    root.querySelector('#month-picker').addEventListener('change', (ev) => {
      if (!ev.target.value) return;
      state.month = ev.target.value;
      drawList();
    });
    const picker = root.querySelector('#user-picker');
    if (picker) {
      picker.addEventListener('change', () => {
        state.userId = picker.value;
        loadDate(state.currentDate);
        drawList();
      });
    }

    loadDate(initialDate);
    drawList();
  }

  BH.views.records = Object.freeze({ render });
})(window.BH = window.BH || {});
