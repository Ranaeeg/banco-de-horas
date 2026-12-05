/* Meu perfil e, para administradores, backup/restauração dos dados. */
(function (BH) {
  'use strict';

  const { MSG, time, store, ui, auth, services, userForm } = BH;
  BH.views = BH.views || {};

  function backupTemplate() {
    return `
      <section class="card" aria-labelledby="backup-title">
        <h2 id="backup-title">Backup dos dados</h2>
        <p class="muted">Os dados ficam salvos neste navegador. Exporte um backup periodicamente ou para levar os dados a outro computador.</p>
        <div class="actions">
          <button class="btn secondary" type="button" data-action="export">Exportar backup (.json)</button>
          <label class="btn secondary file-btn">Restaurar backup
            <input type="file" accept="application/json,.json" data-action="import" class="sr-only"></label>
        </div>
      </section>`;
  }

  function render(root, ctx) {
    const { me } = ctx;
    const admin = auth.isAdmin(me);
    const readonlyInfo = admin ? '' : `
      <p class="hint">Jornada: ${time.formatDuration(me.dailyMinutes)}/dia · Banco desde ${time.formatDateBR(me.startDate)}.
        Alterações de jornada são feitas por um administrador.</p>`;

    root.innerHTML = `
      <header class="page-head"><div><h1>Meu perfil</h1></div></header>
      <form id="profile-form" class="card" novalidate>
        ${ui.errorBox()}
        ${userForm.fields(me, { adminFields: admin })}
        ${readonlyInfo}
        <div class="actions"><button class="btn primary" type="submit">Salvar alterações</button></div>
      </form>
      ${admin ? backupTemplate() : ''}`;

    const form = root.querySelector('#profile-form');
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      ui.guard(async () => {
        const { errors } = await services.saveUser(store.getUser(me.id), userForm.read(form));
        ui.showErrors(form, errors);
        if (errors.length) return;
        ui.toast(MSG.userSaved);
        ctx.refreshShell();
      });
    });

    root.addEventListener('click', (ev) => {
      if (!ev.target.closest('[data-action="export"]')) return;
      ui.download(`banco-de-horas-backup-${time.todayISO()}.json`, store.exportJSON(), 'application/json');
    });

    root.addEventListener('change', (ev) => {
      const input = ev.target.closest('[data-action="import"]');
      if (!input || !input.files.length) return;
      ui.guard(async () => {
        const file = input.files[0];
        input.value = '';
        if (!(await ui.confirm(MSG.confirmImport, { confirmLabel: 'Restaurar', danger: true }))) return;
        store.importJSON(await file.text());
        ui.toast(MSG.backupImported);
        ctx.refreshShell();
      });
    });
  }

  BH.views.profile = Object.freeze({ render });
})(window.BH = window.BH || {});
