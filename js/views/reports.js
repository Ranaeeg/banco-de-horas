/* Relatórios diário, semanal e mensal, com exportação CSV e impressão/PDF. */
(function (BH) {
  'use strict';

  const { C, time, calc, store, ui, auth } = BH;
  const { esc } = ui;
  const { REPORT_TYPES } = C;
  BH.views = BH.views || {};

  // Filtros lembrados enquanto o sistema estiver aberto.
  let filters = null;

  function periodOf(type, ref) {
    if (type === REPORT_TYPES.DAILY) return { from: ref, to: ref, title: `${time.weekdayName(ref)}, ${time.formatDateBR(ref)}` };
    if (type === REPORT_TYPES.WEEKLY) {
      const from = time.startOfWeek(ref);
      const to = time.endOfWeek(ref);
      return { from, to, title: `Semana de ${time.formatDateBR(from)} a ${time.formatDateBR(to)}` };
    }
    const from = time.startOfMonth(ref);
    return { from, to: time.endOfMonth(ref), title: time.monthLabel(ref).replace(/^./, (c) => c.toUpperCase()) };
  }

  function situation(r) {
    if (r.future) return 'Futuro';
    if (r.beforeStart) return 'Antes do início';
    if (r.pending) return 'Em andamento';
    if (calc.isOffDay(r.entry)) return 'Folga / abono';
    if (r.status === C.STATUS.INCOMPLETE) return 'Sem saída';
    if (!r.entry || !r.entry.clockIn) return r.expected ? 'Falta' : 'Fim de semana';
    return 'Normal';
  }

  function build(user, type, ref) {
    const today = time.todayISO();
    const period = periodOf(type, ref);
    const entries = store.getEntries(user.id);
    const rows = calc.periodRows(user, entries, period.from, period.to, today, time.nowMinutes());
    return {
      user, type, period, rows,
      totals: calc.totals(rows),
      accumulated: calc.accumulatedBalance(user, entries, period.to, today),
    };
  }

  function rowTemplate(r) {
    const e = r.entry || {};
    const muted = r.future || r.beforeStart || (!r.entry && !r.expected);
    const brk = e.breakStart ? `${esc(e.breakStart)}–${e.breakEnd ? esc(e.breakEnd) : '…'}` : '—';
    return `
      <tr class="${muted ? 'dim' : ''}">
        <td data-label="Data"><strong>${time.formatDateBR(r.date)}</strong> <span class="muted">${time.weekdayName(r.date).slice(0, 3)}</span></td>
        <td data-label="Entrada">${ui.timeOrDash(e.clockIn)}</td>
        <td data-label="Intervalo">${brk}</td>
        <td data-label="Saída">${ui.timeOrDash(e.clockOut)}</td>
        <td data-label="Trabalhado">${time.formatDuration(r.worked)}</td>
        <td data-label="Previsto">${time.formatDuration(r.expected)}</td>
        <td data-label="Saldo">${r.counted ? ui.balance(r.balance) : '<span class="muted">—</span>'}</td>
        <td data-label="Situação">${esc(situation(r))}</td>
      </tr>`;
  }

  function reportTemplate(rep) {
    const { user, period, totals } = rep;
    // Dias futuros só poluem a tabela; ficam de fora (exceto no diário, que mostra o dia escolhido).
    const rows = rep.type === REPORT_TYPES.DAILY ? rep.rows : rep.rows.filter((r) => !r.future);
    const activities = rows.filter((r) => r.entry && r.entry.activities);
    const fullExpected = rep.rows.reduce((sum, r) => sum + (r.beforeStart ? 0 : r.expected), 0);
    const notes = [
      totals.pendingWorked ? `Hoje (em andamento): ${time.formatDuration(totals.pendingWorked)} trabalhadas, ainda fora dos totais.` : '',
      fullExpected !== totals.expected ? `Previsto para o período completo: ${time.formatDuration(fullExpected)}. Os totais consideram os dias até hoje.` : '',
    ].filter(Boolean);
    const pendingNote = notes.map((n) => `<p class="hint">${esc(n)}</p>`).join('');
    return `
      <div class="report-head">
        <h2>Relatório ${esc(C.REPORT_LABELS[rep.type].toLowerCase())} — ${esc(period.title)}</h2>
        <p class="muted">${esc(user.name)} · ${esc(user.jobTitle)}${user.department ? ` · ${esc(user.department)}` : ''}
          · Jornada de ${time.formatDuration(user.dailyMinutes)}/dia</p>
      </div>
      <div class="grid stats4">
        <div class="stat card"><span class="muted">Horas trabalhadas</span><strong>${time.formatDuration(totals.worked)}</strong></div>
        <div class="stat card"><span class="muted">Horas previstas</span><strong>${time.formatDuration(totals.expected)}</strong></div>
        <div class="stat card"><span class="muted">Saldo do período</span><strong>${ui.balance(totals.balance)}</strong></div>
        <div class="stat card"><span class="muted">Banco acumulado até ${time.formatDateBR(period.to < time.todayISO() ? period.to : time.todayISO())}</span>
          <strong>${ui.balance(rep.accumulated)}</strong></div>
      </div>
      ${pendingNote}
      <section class="card">
        <h3>Horários</h3>
        <table class="table responsive">
          <thead><tr><th>Data</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Trabalhado</th><th>Previsto</th><th>Saldo</th><th>Situação</th></tr></thead>
          <tbody>${rows.map(rowTemplate).join('')}</tbody>
          <tfoot><tr><th>Total</th><td colspan="3"></td><th data-label="Trabalhado">${time.formatDuration(totals.worked)}</th>
            <th data-label="Previsto">${time.formatDuration(totals.expected)}</th><th data-label="Saldo">${ui.balance(totals.balance)}</th><td></td></tr></tfoot>
        </table>
      </section>
      <section class="card">
        <h3>Atividades desenvolvidas</h3>
        ${activities.length ? `<ol class="activity-list">${activities.map((r) => `
          <li><strong>${time.weekdayName(r.date)}, ${time.formatDateBR(r.date)}</strong><p>${esc(r.entry.activities)}</p></li>`).join('')}</ol>`
          : '<p class="muted empty">Nenhuma atividade registrada no período.</p>'}
      </section>`;
  }

  const csvCell = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;

  /** CSV com ";" e BOM UTF-8, para abrir corretamente no Excel em português. */
  function toCsv(rep) {
    const header = ['Data', 'Dia da semana', 'Tipo', 'Entrada', 'Início intervalo', 'Fim intervalo', 'Saída',
      'Trabalhado', 'Previsto', 'Saldo', 'Situação', 'Atividades'];
    const lines = rep.rows.map((r) => {
      const e = r.entry || {};
      return [time.formatDateBR(r.date), time.weekdayName(r.date), e.dayType ? C.DAY_TYPE_LABELS[e.dayType] : '',
        e.clockIn, e.breakStart, e.breakEnd, e.clockOut, time.formatDuration(r.worked), time.formatDuration(r.expected),
        r.counted ? time.formatDuration(r.balance, true) : '', situation(r), e.activities];
    });
    const meta = [
      ['Colaborador', rep.user.name], ['Cargo', rep.user.jobTitle], ['Período', rep.period.title], [],
    ];
    const footer = [[], ['Total trabalhado', time.formatDuration(rep.totals.worked)],
      ['Total previsto', time.formatDuration(rep.totals.expected)],
      ['Saldo do período', time.formatDuration(rep.totals.balance, true)],
      ['Banco acumulado', time.formatDuration(rep.accumulated, true)]];
    const all = [...meta, header, ...lines, ...footer];
    return `﻿${all.map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
  }

  function refInput(type, ref) {
    return type === REPORT_TYPES.MONTHLY
      ? `<label>Mês <input type="month" name="ref" value="${ref.slice(0, 7)}" required></label>`
      : `<label>${type === REPORT_TYPES.WEEKLY ? 'Qualquer dia da semana' : 'Data'} <input type="date" name="ref" value="${ref}" required></label>`;
  }

  function render(root, ctx) {
    const { me } = ctx;
    const admin = auth.isAdmin(me);
    filters = filters && (admin || filters.userId === me.id)
      ? filters : { userId: me.id, type: REPORT_TYPES.MONTHLY, ref: time.todayISO() };
    if (admin && ctx.params.user && store.getUser(ctx.params.user)) filters = { ...filters, userId: ctx.params.user };

    const users = admin ? store.getUsers().slice().sort((a, b) => a.name.localeCompare(b.name)) : [me];
    const userOpts = Object.fromEntries(users.map((u) => [u.id, u.name]));

    root.innerHTML = `
      <header class="page-head no-print">
        <div><h1>Relatórios</h1><p class="muted">Filtre por colaborador e período. Exporte em CSV ou imprima/salve em PDF.</p></div>
      </header>
      <form id="report-filters" class="card filters no-print">
        ${admin ? `<label>Colaborador <select name="userId">${ui.options(userOpts, filters.userId)}</select></label>` : ''}
        <label>Tipo <select name="type">${ui.options(C.REPORT_LABELS, filters.type)}</select></label>
        <span data-ref>${refInput(filters.type, filters.ref)}</span>
        <div class="actions">
          <button type="button" class="btn secondary" data-export="csv">Exportar CSV</button>
          <button type="button" class="btn secondary" data-export="print">Imprimir / PDF</button>
        </div>
      </form>
      <div data-report></div>`;

    const form = root.querySelector('#report-filters');
    const host = root.querySelector('[data-report]');
    let current = null;

    function draw() {
      const user = store.getUser(filters.userId) || me;
      current = build(user, filters.type, filters.ref);
      host.innerHTML = reportTemplate(current);
    }

    form.addEventListener('change', (ev) => {
      const v = ui.formValues(form);
      const typeChanged = ev.target.name === 'type';
      // input month devolve AAAA-MM; normalizamos sempre para uma data completa.
      const ref = v.ref && v.ref.length === 7 ? `${v.ref}-01` : v.ref;
      filters = {
        userId: v.userId || me.id,
        type: v.type,
        ref: time.isISODate(ref) ? ref : filters.ref,
      };
      if (typeChanged) form.querySelector('[data-ref]').innerHTML = refInput(filters.type, filters.ref);
      draw();
    });
    form.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-export]');
      if (!btn) return;
      if (btn.dataset.export === 'print') return window.print();
      const name = `relatorio-${filters.type}-${current.period.from}-${current.user.name.replace(/\W+/g, '_')}.csv`;
      return ui.download(name, toCsv(current), 'text/csv;charset=utf-8');
    });

    draw();
  }

  BH.views.reports = Object.freeze({ render });
})(window.BH = window.BH || {});
