/* Campos do cadastro de usuário, compartilhados por Configuração inicial, Usuários e Meu perfil. */
(function (BH) {
  'use strict';

  const { C, time, ui } = BH;
  const { esc } = ui;

  /**
   * @param user valores iniciais
   * @param opts.adminFields mostra carga horária, data de início, saldo inicial e perfil
   * @param opts.isNew senha obrigatória
   * @param opts.lockAccess perfil fixo (ex.: primeiro administrador)
   */
  function fields(user, { adminFields = false, isNew = false, lockAccess = false } = {}) {
    const passwordHint = isNew ? `mínimo ${C.MIN_PASSWORD_LENGTH} caracteres` : 'deixe em branco para manter a atual';
    const admin = adminFields ? `
      <label>Carga horária diária
        <input type="time" name="dailyHours" required value="${time.fromMinutes(user.dailyMinutes)}">
        <small>Usada no cálculo do saldo (segunda a sexta).</small>
      </label>
      <label>Início do banco de horas
        <input type="date" name="startDate" required value="${esc(user.startDate)}">
        <small>Dias anteriores não entram no saldo.</small>
      </label>
      <label>Saldo inicial
        <input type="text" name="initialBalance" inputmode="numeric" pattern="[+\\-]?\\d{1,4}:[0-5]\\d"
          value="${time.durationToInput(user.initialBalanceMinutes)}" placeholder="+00:00">
        <small>Saldo trazido de outro controle, ex.: +05:30 ou -02:00.</small>
      </label>
      <label>Perfil de acesso
        <select name="access" ${lockAccess ? 'disabled' : ''}>${ui.options(C.ACCESS_LABELS, user.access)}</select>
      </label>` : '';

    return `
      <div class="form-grid">
        <label>Nome completo <input name="name" required autocomplete="name" value="${esc(user.name)}"></label>
        <label>E-mail (login) <input type="email" name="email" required autocomplete="username" value="${esc(user.email)}"></label>
        <label>Senha <input type="password" name="password" autocomplete="new-password" ${isNew ? 'required' : ''}>
          <small>${passwordHint}</small></label>
        <label>Cargo / função <input name="jobTitle" required value="${esc(user.jobTitle)}"></label>
        <label>Departamento / equipe <input name="department" value="${esc(user.department)}" placeholder="Opcional"></label>
        ${admin}
      </div>`;
  }

  /** Lê apenas os campos presentes no formulário; os demais ficam como estão no usuário. */
  function read(form) {
    const v = ui.formValues(form);
    const data = {
      name: v.name, email: v.email, password: v.password, jobTitle: v.jobTitle, department: v.department,
    };
    if ('dailyHours' in v) data.dailyMinutes = v.dailyHours ? time.toMinutes(v.dailyHours) : null;
    if ('startDate' in v) data.startDate = v.startDate;
    if ('initialBalance' in v) data.initialBalanceMinutes = v.initialBalance === '' ? 0 : time.parseDuration(v.initialBalance);
    if ('access' in v) data.access = v.access;
    return data;
  }

  BH.userForm = Object.freeze({ fields, read });
})(window.BH = window.BH || {});
