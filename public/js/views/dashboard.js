/* Dashboard: status do dia, batida de ponto (relógio do servidor), saldo acumulado e relatório do dia. */
import { returnsOf } from '/shared/calc.js';
import { C, MSG } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { api } from '../api.js';
import * as ui from '../ui/ui.js';

const { esc } = ui;

/** Batidas que pedem confirmação antes de gravar. */
const CONFIRMATIONS = Object.freeze({
  clockOut: MSG.confirmClockOut,
  returnIn: MSG.confirmReturnIn,
  returnOut: MSG.confirmReturnOut,
});

const progressPct = (day) => (day.expected ? Math.min(100, Math.round((day.worked / day.expected) * 100)) : 100);

function punchButtons(s) {
  if (!s.nextPunches.length) {
    return '<p class="muted">Jornada de hoje encerrada. Ajustes podem ser feitos em <a href="#/ponto">Registro de ponto</a>.</p>';
  }
  const note = s.carried
    ? `<p class="alert warn">O retorno iniciado ontem às ${esc(s.carried.start)} continua aberto.</p>`
    : s.nextPunches[0] === 'returnIn'
      ? '<p class="muted">Jornada de hoje encerrada. Precisou voltar ao trabalho?</p>'
      : '';
  const main = (field, i) => (i === 0 && field !== 'returnIn' ? 'primary big' : 'secondary big');
  return (
    note +
    s.nextPunches
      .map(
        (field, i) => `
      <button class="btn ${main(field, i)}" type="button" data-punch="${field}">
        ${esc(C.PUNCH_ACTION_LABELS[field])}</button>`,
      )
      .join('')
  );
}

function alerts(s, isAdmin) {
  const open = s.openPast.length
    ? `<div class="alert warn" role="alert">Há dias sem horário de saída: ${s.openPast
        .map((d) => `<a href="#/ponto?date=${d}">${time.formatDateBR(d)}</a>`)
        .join(
          ', ',
        )}. Eles não somam horas até serem ajustados${isAdmin ? '' : ' (envie uma solicitação de ajuste)'}.</div>`
    : '';
  const pending = s.pendingAdjustments
    ? `<div class="alert info" role="status"><a href="#/ajustes">${s.pendingAdjustments} solicitação(ões) de ajuste
        aguardando análise</a>.</div>`
    : '';
  const backup = s.backup && !s.backup.ok ? `<div class="alert warn" role="alert">${esc(MSG.backupFailed)}</div>` : '';
  return backup + open + pending;
}

function recentList(rows) {
  if (!rows.length) return ui.emptyTemplate('Nenhum dia registrado nos últimos 7 dias.');
  return `<ul class="day-list">${rows
    .map(
      (r) => `
      <li>
        <a href="#/ponto?date=${r.date}">
          <span><strong>${time.weekdayName(r.date)}</strong> <span class="muted">${time.formatDateBR(r.date)}</span></span>
          <span class="muted">${r.entry ? time.formatDuration(r.worked) : r.holiday ? esc(r.holiday) : 'sem registro'}</span>
          ${ui.balance(r.balance)}
        </a>
      </li>`,
    )
    .join('')}</ul>`;
}

function todayBadge(s) {
  if (s.entry && s.entry.dayType === C.DAY_TYPES.OFF) return `<span class="badge">${esc(C.DAY_TYPE_LABELS.off)}</span>`;
  if (s.day.holiday && !s.entry) return `<span class="badge">Feriado: ${esc(s.day.holiday)}</span>`;
  return ui.statusBadge(s.day.status);
}

function template(s, isAdmin) {
  const e = s.entry || {};
  const times = C.PUNCH_FIELDS.map(
    (f) => `<div><dt>${esc(C.PUNCH_LABELS[f])}</dt><dd data-time="${f}">${ui.timeOrDash(e[f])}</dd></div>`,
  ).join('');
  const returns = returnsOf(s.entry)
    .map(
      (r) => `<div><dt>${esc(C.PUNCH_LABELS.returnIn)}</dt><dd>${ui.timeOrDash(r.start)}</dd></div>
        <div><dt>${esc(C.PUNCH_LABELS.returnOut)}</dt><dd>${ui.timeOrDash(r.end)}</dd></div>`,
    )
    .join('');
  return `
    <header class="page-head">
      <div>
        <h1>Olá, ${esc(s.user.name.split(' ')[0])}</h1>
        <p class="muted">${time.weekdayName(s.today)}, ${time.formatDateBR(s.today)}</p>
      </div>
    </header>
    ${alerts(s, isAdmin)}
    <div class="grid dash">
      <section class="card today" aria-labelledby="today-title">
        <div class="card-head">
          <h2 id="today-title">Hoje</h2>
          ${todayBadge(s)}
        </div>
        <p class="big-number" data-live="worked">${time.formatDuration(s.day.worked)}</p>
        <p class="muted">${
          s.day.expected
            ? `trabalhadas de ${time.formatDuration(s.day.expected)} previstas`
            : 'trabalhadas · sem jornada prevista hoje (tudo conta como crédito)'
        }</p>
        <div class="progress" role="progressbar" aria-label="Progresso da jornada" aria-valuemin="0" aria-valuemax="100"
          aria-valuenow="${progressPct(s.day)}"><span data-live="progress"></span></div>
        <dl class="times">${times}${returns}</dl>
        <div class="punch-actions">${punchButtons(s)}</div>
        <p class="hint" data-live="status" aria-live="polite"></p>
      </section>

      <section class="card bank" aria-labelledby="bank-title">
        <h2 id="bank-title">Banco de horas</h2>
        <p class="big-number ${ui.balanceClass(s.accumulated)}" data-testid="accumulated">${time.formatDuration(s.accumulated, true)}</p>
        <p class="muted">Saldo acumulado ${s.accumulated >= 0 ? '(crédito)' : '(débito)'}</p>
        <dl class="stats">
          <div><dt>Saldo da semana</dt><dd>${ui.balance(s.week.balance)}</dd></div>
          <div><dt>Saldo do mês</dt><dd>${ui.balance(s.month.balance)}</dd></div>
        </dl>
        <p class="hint">O dia de hoje entra no saldo após o registro de saída.</p>
        ${s.backup?.ok ? `<p class="hint">${esc(MSG.backupDone(time.formatDateBR(s.backup.date)))}</p>` : ''}
      </section>

      <section class="card activities" aria-labelledby="act-title">
        <h2 id="act-title">Relatório do dia</h2>
        <form id="activities-form">
          ${ui.errorBox()}
          <label class="sr-only" for="activities">O que foi desenvolvido hoje</label>
          <textarea id="activities" name="activities" rows="6"
            placeholder="Tarefas concluídas, projetos, observações, pendências...">${esc(e.activities)}</textarea>
          <div class="actions">
            <button class="btn primary" type="submit">Salvar relatório</button>
            <a class="btn ghost" href="#/ponto?date=${s.today}">${isAdmin ? 'Ajustar horários' : 'Solicitar ajuste'}</a>
          </div>
        </form>
      </section>

      <section class="card recent" aria-labelledby="recent-title">
        <h2 id="recent-title">Últimos dias</h2>
        ${recentList(s.recent)}
      </section>
    </div>`;
}

/** Largura da barra via CSSOM (a CSP não permite estilo inline no HTML). */
function setProgress(root, day) {
  const bar = root.querySelector('[data-live="progress"]');
  if (!bar) return;
  bar.style.width = `${progressPct(day)}%`;
  bar.parentElement.setAttribute('aria-valuenow', String(progressPct(day)));
}

export async function render(root, ctx) {
  const { isAdmin } = ctx;
  let state = null;
  // Diferença entre o relógio do servidor e o do navegador: só para mostrar a hora na confirmação.
  let clockOffsetMs = 0;
  // Dia a que o relatório em edição pertence: não muda se a meia-noite passar com a tela aberta.
  let formDate = '';

  const serverNow = () => new Date(Date.now() + clockOffsetMs);

  const draw = (s) => {
    state = s;
    formDate = s.today;
    clockOffsetMs = new Date(s.serverTime).getTime() - Date.now();
    root.innerHTML = template(s, isAdmin);
    setProgress(root, s.day);
  };

  /** Recarrega preservando o texto do relatório em edição. */
  async function reload() {
    const draft = root.querySelector('#activities')?.value;
    const draftDate = formDate;
    draw(await api.dashboard());
    if (draft !== undefined && draftDate === formDate) root.querySelector('#activities').value = draft;
  }

  // Atualiza só os números da jornada em andamento, sem redesenhar o formulário em edição.
  async function refreshLive() {
    const status = root.querySelector('[data-live="status"]');
    try {
      const s = await api.dashboard();
      state = s;
      root.querySelector('[data-live="worked"]').textContent = time.formatDuration(s.day.worked);
      setProgress(root, s.day);
      if (status) status.textContent = '';
    } catch (err) {
      if (status) status.textContent = `Não foi possível atualizar as horas agora: ${err.message}`;
    }
  }

  async function doPunch(button) {
    const field = button.dataset.punch;
    if (
      CONFIRMATIONS[field] &&
      !(await ui.confirm(CONFIRMATIONS[field](time.nowHHMM(serverNow())), {
        confirmLabel: C.PUNCH_ACTION_LABELS[field],
      }))
    ) {
      return;
    }
    button.disabled = true;
    try {
      const res = await api.punch(field);
      ui.toast(MSG.punched(C.PUNCH_LABELS[field], res.time));
      await reload();
    } finally {
      button.disabled = false;
    }
  }

  root.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-punch]');
    if (btn) ui.guard(() => doPunch(btn));
  });
  root.addEventListener('submit', async (ev) => {
    if (ev.target.id !== 'activities-form') return;
    ev.preventDefault();
    const form = ev.target;
    const saved = await ui.submit(form, () => api.saveActivities(state.user.id, formDate, form.activities.value));
    if (saved) ui.toast(MSG.activitiesSaved);
  });

  await ui.load(root, api.dashboard, draw);
  // O intervalo mantém as horas de hoje atualizadas (calculadas no servidor) enquanto a tela está aberta.
  const timer = setInterval(refreshLive, C.LIVE_REFRESH_MS);
  ctx.onCleanup(() => clearInterval(timer));
}
