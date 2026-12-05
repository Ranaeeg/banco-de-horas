/* Gestão de usuários (somente administradores). */
(function (BH) {
  'use strict';

  const { C, MSG, time, calc, store, ui, services, userForm } = BH;
  const { esc } = ui;
  BH.views = BH.views || {};

  function listTemplate(me) {
    const today = time.todayISO();
    const users = store.getUsers().slice().sort((a, b) => a.name.localeCompare(b.name));
    return `
      <table class="table responsive">
        <thead><tr><th>Nome</th><th>E-mail</th><th>Cargo</th><th>Departamento</th><th>Jornada</th><th>Perfil</th><th>Saldo</th><th><span class="sr-only">Ações</span></th></tr></thead>
        <tbody>${users.map((u) => `
          <tr>
            <td data-label="Nome"><strong>${esc(u.name)}</strong>${u.id === me.id ? ' <span class="badge">você</span>' : ''}</td>
            <td data-label="E-mail">${esc(u.email)}</td>
            <td data-label="Cargo">${esc(u.jobTitle)}</td>
            <td data-label="Departamento">${esc(u.department) || '<span class="muted">—</span>'}</td>
            <td data-label="Jornada">${time.formatDuration(u.dailyMinutes)}/dia</td>
            <td data-label="Perfil">${esc(C.ACCESS_LABELS[u.access])}</td>
            <td data-label="Saldo">${ui.balance(calc.accumulatedBalance(u, store.getEntries(u.id), today, today))}</td>
            <td class="row-actions">
              <button class="btn small ghost" data-edit="${esc(u.id)}" aria-label="Editar ${esc(u.name)}">Editar</button>
              <a class="btn small ghost" href="#/relatorios?user=${encodeURIComponent(u.id)}" aria-label="Relatório de ${esc(u.name)}">Relatório</a>
            </td>
          </tr>`).join('')}</tbody>
      </table>`;
  }

  function formTemplate(user) {
    const isNew = !user.id;
    return `
      <form id="user-form" class="card" novalidate>
        <div class="card-head"><h2>${isNew ? 'Novo usuário' : `Editar ${esc(user.name)}`}</h2></div>
        ${ui.errorBox()}
        ${userForm.fields(user, { adminFields: true, isNew })}
        <div class="actions">
          <button class="btn primary" type="submit">Salvar</button>
          <button class="btn ghost" type="button" data-action="cancel">Cancelar</button>
          ${isNew ? '' : '<button class="btn danger" type="button" data-action="delete">Excluir usuário</button>'}
        </div>
      </form>`;
  }

  function render(root, ctx) {
    const { me } = ctx;
    root.innerHTML = `
      <header class="page-head">
        <div><h1>Usuários</h1><p class="muted">Cadastro de colaboradores, jornada e perfil de acesso.</p></div>
        <button class="btn primary" data-action="new">Novo usuário</button>
      </header>
      <div data-form></div>
      <section class="card" data-list></section>`;

    const formHost = root.querySelector('[data-form]');
    const listHost = root.querySelector('[data-list]');
    let editing = null;

    const drawList = () => { listHost.innerHTML = listTemplate(me); };
    const closeForm = () => { editing = null; formHost.innerHTML = ''; };

    function openForm(user) {
      editing = user;
      formHost.innerHTML = formTemplate(user || services.newUserDefaults());
      formHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
      formHost.querySelector('input[name="name"]').focus();
    }

    async function onSubmit(form) {
      const { errors } = await services.saveUser(editing, userForm.read(form));
      ui.showErrors(form, errors);
      if (errors.length) return;
      ui.toast(MSG.userSaved);
      closeForm();
      drawList();
      ctx.refreshShell();
    }

    async function onDelete() {
      if (!(await ui.confirm(MSG.confirmDeleteUser(editing.name), { confirmLabel: 'Excluir', danger: true }))) return;
      const errors = services.deleteUser(editing, me);
      if (errors.length) return ui.toast(errors.join(' '), 'error');
      ui.toast(MSG.userDeleted);
      closeForm();
      return drawList();
    }

    root.addEventListener('submit', (ev) => {
      if (ev.target.id !== 'user-form') return;
      ev.preventDefault();
      ui.guard(() => onSubmit(ev.target));
    });
    root.addEventListener('click', (ev) => {
      const action = ev.target.closest('[data-action]');
      const edit = ev.target.closest('[data-edit]');
      if (edit) openForm(store.getUser(edit.dataset.edit));
      if (!action) return;
      if (action.dataset.action === 'new') openForm(null);
      if (action.dataset.action === 'cancel') closeForm();
      if (action.dataset.action === 'delete') ui.guard(onDelete);
    });

    drawList();
  }

  BH.views.users = Object.freeze({ render });
})(window.BH = window.BH || {});
