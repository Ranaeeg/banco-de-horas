/* Gestão de usuários (somente administradores). Saldos calculados no servidor. */
import { C, MSG } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { api } from '../api.js';
import * as ui from '../ui/ui.js';
import * as userForm from '../ui/userForm.js';

const { esc } = ui;

const workdaysLabel = (days) =>
  [1, 2, 3, 4, 5, 6, 0]
    .filter((d) => days.includes(d))
    .map((d) => time.WEEKDAY_NAMES[d].slice(0, 3))
    .join(', ');

function listTemplate(users, me) {
  if (!users.length) return ui.emptyTemplate('Nenhum usuário cadastrado.');
  return `
    <table class="table responsive">
      <thead><tr><th>Nome</th><th>E-mail</th><th>Cargo</th><th>Departamento</th><th>Jornada</th><th>Perfil</th><th>Saldo</th><th><span class="sr-only">Ações</span></th></tr></thead>
      <tbody>${users
        .slice()
        .sort(ui.byName)
        .map(
          (u) => `
        <tr>
          <td data-label="Nome"><strong>${esc(u.name)}</strong>${u.id === me.id ? ' <span class="badge">você</span>' : ''}</td>
          <td data-label="E-mail">${esc(u.email)}</td>
          <td data-label="Cargo">${esc(u.jobTitle)}</td>
          <td data-label="Departamento">${esc(u.department) || '<span class="muted">—</span>'}</td>
          <td data-label="Jornada">${time.formatDuration(u.dailyMinutes)}/dia <span class="muted">(${esc(workdaysLabel(u.workdays))})</span></td>
          <td data-label="Perfil">${esc(C.ACCESS_LABELS[u.access])}</td>
          <td data-label="Saldo">${ui.balance(u.balance)}</td>
          <td class="row-actions">
            <button class="btn small ghost" type="button" data-edit="${esc(u.id)}" aria-label="Editar ${esc(u.name)}">Editar</button>
            <a class="btn small ghost" href="#/relatorios?user=${encodeURIComponent(u.id)}" aria-label="Relatório de ${esc(u.name)}">Relatório</a>
          </td>
        </tr>`,
        )
        .join('')}</tbody>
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

export async function render(root, ctx) {
  const { me } = ctx;
  root.innerHTML = `
    <header class="page-head">
      <div><h1>Usuários</h1><p class="muted">Cadastro de colaboradores, jornada, dias de trabalho e perfil de acesso.</p></div>
      <button class="btn primary" type="button" data-action="new">Novo usuário</button>
    </header>
    <div data-form></div>
    <section class="card" data-list></section>`;

  const formHost = root.querySelector('[data-form]');
  const listHost = root.querySelector('[data-list]');
  let users = [];
  let editing = null;

  const drawList = () =>
    ui.load(listHost, api.listUsers, (data) => {
      users = data.users;
      listHost.innerHTML = listTemplate(users, me);
    });
  const closeForm = () => {
    editing = null;
    formHost.innerHTML = '';
  };

  function openForm(user) {
    editing = user;
    formHost.innerHTML = formTemplate(user || userForm.newUserDefaults());
    formHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
    formHost.querySelector('input[name="name"]').focus();
  }

  async function onSubmit(form) {
    const fields = userForm.read(form);
    const res = await ui.submit(form, () => (editing ? api.updateUser(editing.id, fields) : api.createUser(fields)));
    if (!res) return;
    ui.toast(MSG.userSaved);
    if (res.user.id === me.id) ctx.updateMe(res.user);
    closeForm();
    await drawList();
  }

  async function onDelete() {
    if (!(await ui.confirm(MSG.confirmDeleteUser(editing.name), { confirmLabel: 'Excluir', danger: true }))) return;
    await api.deleteUser(editing.id);
    ui.toast(MSG.userDeleted);
    closeForm();
    await drawList();
  }

  root.addEventListener('submit', (ev) => {
    if (ev.target.id !== 'user-form') return;
    ev.preventDefault();
    ui.guard(() => onSubmit(ev.target));
  });
  root.addEventListener('click', (ev) => {
    const action = ev.target.closest('[data-action]')?.dataset.action;
    const edit = ev.target.closest('[data-edit]');
    if (edit) openForm(users.find((u) => u.id === edit.dataset.edit));
    if (action === 'new') openForm(null);
    if (action === 'cancel') closeForm();
    if (action === 'delete') ui.guard(onDelete);
  });

  await drawList();
}
