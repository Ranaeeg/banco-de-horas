/* Meu perfil e, para administradores, backup (exportar/importar .json). */
import { MSG } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { ApiError, api } from '../api.js';
import * as ui from '../ui/ui.js';
import * as userForm from '../ui/userForm.js';

function backupTemplate() {
  return `
    <section class="card" aria-labelledby="backup-title">
      <h2 id="backup-title">Backup dos dados</h2>
      <p class="muted">Os dados ficam no banco do servidor. Exporte um backup .json periodicamente; importar um backup
        mescla os dados (usuários pelo e-mail; registros do backup substituem os do mesmo dia). Backups da versão
        antiga, só de navegador, também são aceitos.</p>
      <div class="actions">
        <button class="btn secondary" type="button" data-action="export">Exportar backup (.json)</button>
        <label class="btn secondary file-btn">Importar backup
          <input type="file" accept="application/json,.json" data-action="import" class="sr-only"></label>
      </div>
    </section>`;
}

async function importFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new ApiError(400, [MSG.importInvalid]);
  }
  if (!(await ui.confirm(MSG.confirmImport, { confirmLabel: 'Importar', danger: true }))) return;
  const { summary } = await api.importBackup(data);
  ui.toast(MSG.backupImported(summary));
}

export async function render(root, ctx) {
  const { isAdmin } = ctx;
  const data = await ui.load(
    root,
    () => api.getUser(ctx.me.id),
    () => {},
  );
  if (!data) return;
  const me = data.user;
  const readonlyInfo = isAdmin
    ? ''
    : `<p class="hint">Jornada: ${time.formatDuration(me.dailyMinutes)}/dia · Banco desde ${time.formatDateBR(me.startDate)}.
        Alterações de jornada são feitas por um administrador.</p>`;

  root.innerHTML = `
    <header class="page-head"><div><h1>Meu perfil</h1></div></header>
    <form id="profile-form" class="card" novalidate>
      ${ui.errorBox()}
      ${userForm.fields(me, { adminFields: isAdmin })}
      ${readonlyInfo}
      <div class="actions"><button class="btn primary" type="submit">Salvar alterações</button></div>
    </form>
    ${isAdmin ? backupTemplate() : ''}`;

  const form = root.querySelector('#profile-form');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const res = await ui.submit(form, () => api.updateUser(me.id, userForm.read(form)));
    if (!res) return;
    form.password.value = '';
    ui.toast(MSG.userSaved);
    ctx.updateMe(res.user);
  });

  root.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-action="export"]')) ui.guard(api.downloadBackup);
  });
  root.addEventListener('change', (ev) => {
    const input = ev.target.closest('[data-action="import"]');
    if (!input || !input.files.length) return;
    const file = input.files[0];
    input.value = '';
    ui.guard(() => importFile(file));
  });
}
