/* Tela de entrada: configuração do primeiro administrador ou login. */
(function (BH) {
  'use strict';

  const { C, MSG, ui, auth, services, userForm } = BH;
  BH.views = BH.views || {};

  function renderSetup(root, ctx) {
    const defaults = { ...services.newUserDefaults(), access: C.ACCESS.ADMIN };
    root.innerHTML = `
      <section class="auth-card card">
        <h1>Bem-vindo ao Banco de Horas</h1>
        <p class="muted">Primeiro acesso: cadastre o administrador. Depois ele poderá cadastrar os demais usuários.</p>
        <form id="setup-form" novalidate>
          ${ui.errorBox()}
          ${userForm.fields(defaults, { adminFields: true, isNew: true, lockAccess: true })}
          <div class="actions"><button class="btn primary" type="submit">Criar administrador e entrar</button></div>
        </form>
      </section>`;

    const form = root.querySelector('#setup-form');
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      ui.guard(async () => {
        const { errors, user } = await services.saveUser(null, { ...userForm.read(form), access: C.ACCESS.ADMIN });
        ui.showErrors(form, errors);
        if (errors.length) return;
        auth.startSession(user);
        ctx.navigate('dashboard');
      });
    });
  }

  function renderLogin(root, ctx) {
    root.innerHTML = `
      <section class="auth-card card">
        <h1>Entrar</h1>
        <p class="muted">Acesse com seu e-mail e senha.</p>
        <form id="login-form" novalidate>
          ${ui.errorBox()}
          <div class="form-grid single">
            <label>E-mail <input type="email" name="email" required autocomplete="username" autofocus></label>
            <label>Senha <input type="password" name="password" required autocomplete="current-password"></label>
          </div>
          <div class="actions"><button class="btn primary" type="submit">Entrar</button></div>
        </form>
      </section>`;

    const form = root.querySelector('#login-form');
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      ui.guard(async () => {
        const { email, password } = ui.formValues(form);
        const user = await auth.login(email, password);
        ui.showErrors(form, user ? [] : [MSG.loginFailed]);
        if (user) ctx.navigate('dashboard');
      });
    });
  }

  BH.views.login = Object.freeze({
    render(root, ctx) {
      return ctx.hasUsers ? renderLogin(root, ctx) : renderSetup(root, ctx);
    },
  });
})(window.BH = window.BH || {});
