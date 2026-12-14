/* Relatórios diário, semanal e mensal (calculados no servidor), com exportação CSV e PDF gerados no servidor. */
import { C } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { api } from '../api.js';
import * as ui from '../ui/ui.js';

const { esc } = ui;
const { REPORT_TYPES } = C;

// Filtros lembrados enquanto o sistema estiver aberto.
let filters = null;

function rowTemplate(r) {
  const e = r.entry || {};
  const muted = r.future || r.beforeStart || (!r.entry && !r.expected);
  const brk = e.breakStart ? `${esc(e.breakStart)}–${e.breakEnd ? esc(e.breakEnd) : '…'}` : '—';
  return `
    <tr class="${muted ? 'dim' : ''}">
      <td data-label="Data"><strong>${time.formatDateBR(r.date)}</strong> <span class="muted">${time.weekdayName(r.date).slice(0, 3)}</span></td>
      <td data-label="Entrada">${ui.timeOrDash(e.clockIn)}</td>
      <td data-label="Intervalo">${brk}</td>
      <td data-label="Saída">${ui.timeOrDash(e.clockOut)}${ui.returnsNote(e)}</td>
      <td data-label="Trabalhado">${time.formatDuration(r.worked)}</td>
      <td data-label="Previsto">${time.formatDuration(r.expected)}</td>
      <td data-label="Saldo">${r.counted ? ui.balance(r.balance) : '<span class="muted">—</span>'}</td>
      <td data-label="Situação">${esc(r.situation)}</td>
    </tr>`;
}

function reportTemplate(rep) {
  const { user, period, totals } = rep;
  const activities = rep.visibleRows.filter((r) => r.entry && r.entry.activities);
  const notes = [
    totals.pendingWorked
      ? `Hoje (em andamento): ${time.formatDuration(totals.pendingWorked)} trabalhadas, ainda fora dos totais.`
      : '',
    rep.fullExpected !== totals.expected
      ? `Previsto para o período completo: ${time.formatDuration(rep.fullExpected)}. Os totais consideram os dias até hoje.`
      : '',
  ].filter(Boolean);
  return `
    <div class="report-head">
      <h2>Relatório ${esc(C.REPORT_LABELS[rep.type].toLowerCase())} — ${esc(period.title)}</h2>
      <p class="muted">${esc(user.name)} · ${esc(user.jobTitle)}${user.department ? ` · ${esc(user.department)}` : ''}
        · Jornada de ${time.formatDuration(user.dailyMinutes)}/dia</p>
    </div>
    <div class="grid stats4">
      <div class="stat card"><span class="muted">Horas trabalhadas</span><strong data-testid="total-worked">${time.formatDuration(totals.worked)}</strong></div>
      <div class="stat card"><span class="muted">Horas previstas</span><strong data-testid="total-expected">${time.formatDuration(totals.expected)}</strong></div>
      <div class="stat card"><span class="muted">Saldo do período</span><strong data-testid="total-balance">${ui.balance(totals.balance)}</strong></div>
      <div class="stat card"><span class="muted">Banco acumulado até ${time.formatDateBR(rep.accumulatedUntil)}</span>
        <strong>${ui.balance(rep.accumulated)}</strong></div>
    </div>
    ${notes.map((n) => `<p class="hint">${esc(n)}</p>`).join('')}
    <section class="card">
      <h3>Horários</h3>
      ${
        rep.visibleRows.length
          ? `<table class="table responsive">
        <thead><tr><th>Data</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Trabalhado</th><th>Previsto</th><th>Saldo</th><th>Situação</th></tr></thead>
        <tbody>${rep.visibleRows.map(rowTemplate).join('')}</tbody>
        <tfoot><tr><th>Total</th><td colspan="3"></td><th data-label="Trabalhado">${time.formatDuration(totals.worked)}</th>
          <th data-label="Previsto">${time.formatDuration(totals.expected)}</th><th data-label="Saldo">${ui.balance(totals.balance)}</th><td></td></tr></tfoot>
      </table>`
          : ui.emptyTemplate('O período escolhido ainda não começou.')
      }
    </section>
    <section class="card">
      <h3>Atividades desenvolvidas</h3>
      ${
        activities.length
          ? `<ol class="activity-list">${activities
              .map(
                (r) => `
        <li><strong>${time.weekdayName(r.date)}, ${time.formatDateBR(r.date)}</strong><p>${esc(r.entry.activities)}</p></li>`,
              )
              .join('')}</ol>`
          : ui.emptyTemplate('Nenhuma atividade registrada no período.')
      }
    </section>`;
}

function refInput(type, ref) {
  return type === REPORT_TYPES.MONTHLY
    ? `<label>Mês <input type="month" name="ref" value="${ref.slice(0, 7)}" required></label>`
    : `<label>${type === REPORT_TYPES.WEEKLY ? 'Qualquer dia da semana' : 'Data'} <input type="date" name="ref" value="${ref}" required></label>`;
}

export async function render(root, ctx) {
  const { me, isAdmin } = ctx;
  filters =
    filters && (isAdmin || filters.userId === me.id)
      ? filters
      : { userId: me.id, type: REPORT_TYPES.MONTHLY, ref: time.todayISO() };
  if (isAdmin && ctx.params.user) filters = { ...filters, userId: ctx.params.user };

  const usersData = isAdmin ? await ui.load(root, api.listUsers, () => {}) : { users: [me] };
  if (!usersData) return;

  root.innerHTML = `
    <header class="page-head no-print">
      <div><h1>Relatórios</h1><p class="muted">Filtre por colaborador e período. Exporte em CSV ou PDF.</p></div>
    </header>
    <form id="report-filters" class="card filters no-print">
      ${isAdmin ? `<label>Colaborador <select name="userId">${ui.options(ui.userOptions(usersData.users), filters.userId)}</select></label>` : ''}
      <label>Tipo <select name="type">${ui.options(C.REPORT_LABELS, filters.type)}</select></label>
      <span data-ref>${refInput(filters.type, filters.ref)}</span>
      <div class="actions">
        <button type="button" class="btn secondary" data-export="${C.REPORT_FORMATS.CSV}">Exportar CSV</button>
        <button type="button" class="btn secondary" data-export="${C.REPORT_FORMATS.PDF}">Baixar PDF</button>
        <button type="button" class="btn ghost" data-export="print">Imprimir</button>
      </div>
    </form>
    <div data-report></div>`;

  const form = root.querySelector('#report-filters');
  const host = root.querySelector('[data-report]');
  const params = () => ({ userId: filters.userId, type: filters.type, ref: filters.ref });

  const draw = () =>
    ui.load(
      host,
      () => api.report(params()),
      (rep) => {
        host.innerHTML = reportTemplate(rep);
      },
      { label: 'Calculando relatório...' },
    );

  form.addEventListener('change', (ev) => {
    const v = ui.formValues(form);
    const typeChanged = ev.target.name === 'type';
    // input month devolve AAAA-MM; normalizamos sempre para uma data completa.
    const ref = v.ref && v.ref.length === 7 ? `${v.ref}-01` : v.ref;
    filters = { userId: v.userId || me.id, type: v.type, ref: time.isISODate(ref) ? ref : filters.ref };
    if (typeChanged) form.querySelector('[data-ref]').innerHTML = refInput(filters.type, filters.ref);
    draw();
  });
  form.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-export]');
    if (!btn) return;
    if (btn.dataset.export === 'print') {
      window.print();
      return;
    }
    ui.guard(async () => {
      btn.disabled = true;
      try {
        await api.downloadReport(btn.dataset.export, params());
      } finally {
        btn.disabled = false;
      }
    });
  });

  await draw();
}
