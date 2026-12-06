/* Campos do cadastro de usuário, compartilhados por Configuração inicial, Usuários e Meu perfil. */
import { C } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { esc, formValues, options } from './ui.js';

// Segunda primeiro, como no calendário de trabalho brasileiro.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

function workdaysField(selected) {
  const boxes = WEEK_ORDER.map(
    (
      d,
    ) => `<label class="check"><input type="checkbox" name="workdays" value="${d}"${selected.includes(d) ? ' checked' : ''}>
      ${esc(time.WEEKDAY_NAMES[d].slice(0, 3))}</label>`,
  ).join('');
  return `
    <fieldset class="workdays">
      <legend>Dias de trabalho</legend>
      <div class="checks">${boxes}</div>
      <small>Dias com jornada prevista. Trabalho fora deles conta inteiro como crédito.</small>
    </fieldset>`;
}

/**
 * @param user valores iniciais
 * @param opts.adminFields mostra carga horária, dias de trabalho, data de início, saldo inicial e perfil
 * @param opts.isNew senha obrigatória
 * @param opts.lockAccess perfil fixo (ex.: primeiro administrador)
 */
export function fields(user, { adminFields = false, isNew = false, lockAccess = false } = {}) {
  const passwordHint = isNew ? `mínimo ${C.MIN_PASSWORD_LENGTH} caracteres` : 'deixe em branco para manter a atual';
  const admin = adminFields
    ? `
      <label>Carga horária diária
        <input type="time" name="dailyHours" required value="${time.fromMinutes(user.dailyMinutes)}">
        <small>Usada no cálculo do saldo nos dias de trabalho.</small>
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
        <select name="access" ${lockAccess ? 'disabled' : ''}>${options(C.ACCESS_LABELS, user.access)}</select>
      </label>
      ${workdaysField(user.workdays)}`
    : '';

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

/** Lê apenas os campos presentes no formulário; os demais ficam como estão no servidor. */
export function read(form) {
  const v = formValues(form);
  const data = {
    name: v.name,
    email: v.email,
    jobTitle: v.jobTitle,
    department: v.department,
  };
  if (v.password) data.password = v.password;
  if ('dailyHours' in v) data.dailyMinutes = v.dailyHours ? time.toMinutes(v.dailyHours) : null;
  if ('startDate' in v) data.startDate = v.startDate;
  if ('initialBalance' in v)
    data.initialBalanceMinutes = v.initialBalance === '' ? 0 : time.parseDuration(v.initialBalance);
  if ('access' in v) data.access = v.access;
  if (form.querySelector('fieldset.workdays')) {
    data.workdays = Array.from(form.querySelectorAll('input[name="workdays"]:checked'), (i) => Number(i.value));
  }
  return data;
}

/** Valores padrão de um usuário novo (os mesmos que o servidor aplica). */
export const newUserDefaults = () => ({
  name: '',
  email: '',
  jobTitle: '',
  department: '',
  dailyMinutes: C.DEFAULT_DAILY_MINUTES,
  startDate: time.todayISO(),
  initialBalanceMinutes: 0,
  access: C.ACCESS.USER,
  workdays: [...C.DEFAULT_WORKDAYS],
});
