/* Tela de entrada: configuração do primeiro administrador ou login. */
import { C } from '/shared/constants.js';
import { api } from '../api.js';
import { errorBox, formValues, submit } from '../ui/ui.js';
import * as userForm from '../ui/userForm.js';

function renderSetup(root, ctx) {
  const defaults = { ...userForm.newUserDefaults(), access: C.ACCESS.ADMIN };
  root.innerHTML = `
    <section class="auth-card card">
      <h1>Bem-vindo ao Banco de Horas</h1>
      <p class="muted">Primeiro acesso: cadastre o administrador. Depois ele poderá cadastrar os demais usuários.</p>
      <form id="setup-form" novalidate>
        ${errorBox()}
        ${userForm.fields(defaults, { adminFields: true, isNew: true, lockAccess: true })}
        <div class="actions"><button class="btn primary" type="submit">Criar administrador e entrar</button></div>
      </form>
    </section>`;

  const form = root.querySelector('#setup-form');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const res = await submit(form, () => api.setup({ ...userForm.read(form), access: C.ACCESS.ADMIN }));
    if (res) ctx.signedIn(res.user);
  });
}

function renderLogin(root, ctx) {
  root.innerHTML = `
    <section class="auth-card card">
      <h1>Entrar</h1>
      <p class="muted">Acesse com seu e-mail e senha.</p>
      <form id="login-form" novalidate>
        ${errorBox()}
        <div class="form-grid single">
          <label>E-mail <input type="email" name="email" required autocomplete="username" autofocus></label>
          <label>Senha <input type="password" name="password" required autocomplete="current-password"></label>
        </div>
        <div class="actions"><button class="btn primary" type="submit">Entrar</button></div>
      </form>
    </section>`;

  const form = root.querySelector('#login-form');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { email, password } = formValues(form);
    // 401 aqui é senha errada (não sessão expirada): mostra no formulário.
    const res = await submit(form, () => api.login(email, password), { formErrorStatuses: [400, 401, 429] });
    if (res) ctx.signedIn(res.user);
  });
}

export function render(root, ctx) {
  return ctx.needsSetup ? renderSetup(root, ctx) : renderLogin(root, ctx);
}
