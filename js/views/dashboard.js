/* Dashboard: status do dia, batida de ponto, saldo acumulado e relatório do dia. */
(function (BH) {
  'use strict';

  const { C, MSG, time, calc, store, ui, services } = BH;
  const { esc } = ui;
  BH.views = BH.views || {};

  function snapshot(me, now) {
    const today = time.todayISO(now);
    const nowMin = time.nowMinutes(now);
    const entries = store.getEntries(me.id);
    const entry = entries.find((e) => e.date === today) || null;
    return {
      today,
      entry,
      day: calc.dayResult(me, today, entry, today, nowMin),
      accumulated: calc.accumulatedBalance(me, entries, today, today),
      week: calc.totals(calc.periodRows(me, entries, time.startOfWeek(today), today, today, nowMin)),
      month: calc.totals(calc.periodRows(me, entries, time.startOfMonth(today), today, today, nowMin)),
      open: calc.openPastEntries(entries, today),
      recent: calc.periodRows(me, entries, time.addDays(today, -C.RECENT_DAYS), time.addDays(today, -1), today)
        .filter((r) => !r.beforeStart && (r.entry || r.expected > 0))
        .reverse(),
    };
  }

  const progressPct = (day) => (day.expected ? Math.min(100, Math.round((day.worked / day.expected) * 100)) : 100);

  function punchButtons(entry) {
    const next = calc.nextPunches(entry, true);
    if (!next.length) return '<p class="muted">Jornada de hoje encerrada. Ajustes podem ser feitos em <a href="#/ponto">Registro de ponto</a>.</p>';
    return next.map((field, i) => `
      <button class="btn ${i === 0 ? 'primary big' : 'secondary big'}" data-punch="${field}">
        ${esc(C.PUNCH_ACTION_LABELS[field])}</button>`).join('');
  }

  function openWarning(open) {
    if (!open.length) return '';
    const links = open.map((e) => `<a href="#/ponto?date=${e.date}">${time.formatDateBR(e.date)}</a>`).join(', ');
    return `<div class="alert warn" role="alert">Há dias sem horário de saída: ${links}. Eles não somam horas até serem ajustados.</div>`;
  }

  function recentList(rows) {
    if (!rows.length) return '<p class="muted empty">Nenhum dia registrado nos últimos 7 dias.</p>';
    return `<ul class="day-list">${rows.map((r) => `
      <li>
        <a href="#/ponto?date=${r.date}">
          <span><strong>${time.weekdayName(r.date)}</strong> <span class="muted">${time.formatDateBR(r.date)}</span></span>
          <span class="muted">${r.entry ? time.formatDuration(r.worked) : 'sem registro'}</span>
          ${ui.balance(r.balance)}
        </a>
      </li>`).join('')}</ul>`;
  }

  function template(me, s) {
    const e = s.entry || {};
    const times = C.PUNCH_FIELDS.map((f) => `<div><dt>${esc(C.PUNCH_LABELS[f])}</dt><dd>${ui.timeOrDash(e[f])}</dd></div>`).join('');
    const offToday = calc.isOffDay(s.entry);
    return `
      <header class="page-head">
        <div>
          <h1>Olá, ${esc(me.name.split(' ')[0])}</h1>
          <p class="muted">${time.weekdayName(s.today)}, ${time.formatDateBR(s.today)}</p>
        </div>
      </header>
      ${openWarning(s.open)}
      <div class="grid dash">
        <section class="card today" aria-labelledby="today-title">
          <div class="card-head">
            <h2 id="today-title">Hoje</h2>
            ${offToday ? `<span class="badge">${esc(C.DAY_TYPE_LABELS.off)}</span>` : ui.statusBadge(s.day.status)}
          </div>
          <p class="big-number" data-live="worked">${time.formatDuration(s.day.worked)}</p>
          <p class="muted">${s.day.expected
    ? `trabalhadas de ${time.formatDuration(s.day.expected)} previstas`
    : 'trabalhadas · sem jornada prevista hoje (tudo conta como crédito)'}</p>
          <div class="progress" role="progressbar" aria-label="Progresso da jornada" aria-valuemin="0" aria-valuemax="100"
            aria-valuenow="${progressPct(s.day)}"><span data-live="progress" style="width:${progressPct(s.day)}%"></span></div>
          <dl class="times">${times}</dl>
          <div class="punch-actions">${offToday ? '' : punchButtons(s.entry)}</div>
        </section>

        <section class="card bank" aria-labelledby="bank-title">
          <h2 id="bank-title">Banco de horas</h2>
          <p class="big-number ${ui.balanceClass(s.accumulated)}">${time.formatDuration(s.accumulated, true)}</p>
          <p class="muted">Saldo acumulado ${s.accumulated >= 0 ? '(crédito)' : '(débito)'}</p>
          <dl class="stats">
            <div><dt>Saldo da semana</dt><dd>${ui.balance(s.week.balance)}</dd></div>
            <div><dt>Saldo do mês</dt><dd>${ui.balance(s.month.balance)}</dd></div>
          </dl>
          <p class="hint">O dia de hoje entra no saldo após o registro de saída.</p>
        </section>

        <section class="card activities" aria-labelledby="act-title">
          <h2 id="act-title">Relatório do dia</h2>
          <form id="activities-form">
            <label class="sr-only" for="activities">O que foi desenvolvido hoje</label>
            <textarea id="activities" name="activities" rows="6"
              placeholder="Tarefas concluídas, projetos, observações, pendências...">${esc(e.activities)}</textarea>
            <div class="actions">
              <button class="btn primary" type="submit">Salvar relatório</button>
              <a class="btn ghost" href="#/ponto?date=${s.today}">Ajustar horários</a>
            </div>
          </form>
        </section>

        <section class="card recent" aria-labelledby="recent-title">
          <h2 id="recent-title">Últimos dias</h2>
          ${recentList(s.recent)}
        </section>
      </div>`;
  }

  function render(root, ctx) {
    const { me } = ctx;
    let state = snapshot(me, new Date());

    const draw = () => {
      state = snapshot(me, new Date());
      root.innerHTML = template(me, state);
    };

    // Atualiza só os números da jornada em andamento, sem redesenhar o formulário em edição.
    const refreshLive = () => {
      state = snapshot(me, new Date());
      const worked = root.querySelector('[data-live="worked"]');
      const bar = root.querySelector('[data-live="progress"]');
      if (!worked || !bar) return;
      worked.textContent = time.formatDuration(state.day.worked);
      bar.style.width = `${progressPct(state.day)}%`;
      bar.parentElement.setAttribute('aria-valuenow', String(progressPct(state.day)));
    };

    async function doPunch(field) {
      const now = new Date();
      if (field === 'clockOut' && !(await ui.confirm(MSG.confirmClockOut(time.nowHHMM(now)), { confirmLabel: 'Registrar saída' }))) return;
      const { errors } = services.punch(me.id, field, now);
      if (errors.length) return ui.toast(errors.join(' '), 'error');
      ui.toast(MSG.punched(C.PUNCH_LABELS[field], time.nowHHMM(now)));
      const draft = root.querySelector('#activities').value;
      draw();
      root.querySelector('#activities').value = draft;
    }

    root.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-punch]');
      if (btn) ui.guard(() => doPunch(btn.dataset.punch));
    });
    root.addEventListener('submit', (ev) => {
      if (ev.target.id !== 'activities-form') return;
      ev.preventDefault();
      ui.guard(() => {
        const { errors } = services.saveActivities(me.id, state.today, ev.target.activities.value);
        ui.toast(errors.length ? errors.join(' ') : MSG.activitiesSaved, errors.length ? 'error' : 'success');
      });
    });

    draw();
    // O intervalo mantém as horas de hoje atualizadas enquanto a tela está aberta.
    const timer = setInterval(refreshLive, C.LIVE_REFRESH_MS);
    ctx.onCleanup(() => clearInterval(timer));
  }

  BH.views.dashboard = Object.freeze({ render });
})(window.BH = window.BH || {});
