/* Feriados: todos consultam; administradores cadastram e excluem. Feriado zera a jornada prevista do dia. */
import { C, MSG } from '/shared/constants.js';
import * as time from '/shared/time.js';
import { api } from '../api.js';
import * as ui from '../ui/ui.js';

const { esc } = ui;

function listTemplate(holidays, isAdmin, year) {
  const rows = holidays.filter((h) => h.date.startsWith(year));
  if (!rows.length) return ui.emptyTemplate(`Nenhum feriado cadastrado em ${year}.`);
  return `
    <table class="table responsive">
      <thead><tr><th>Data</th><th>Feriado</th><th>Abrangência</th>${isAdmin ? '<th><span class="sr-only">Ações</span></th>' : ''}</tr></thead>
      <tbody>${rows
        .map(
          (h) => `
        <tr>
          <td data-label="Data"><strong>${time.formatDateBR(h.date)}</strong> <span class="muted">${time.weekdayName(h.date).slice(0, 3)}</span></td>
          <td data-label="Feriado">${esc(h.name)}</td>
          <td data-label="Abrangência">${esc(C.HOLIDAY_SCOPE_LABELS[h.scope])}</td>
          ${
            isAdmin
              ? `<td class="row-actions"><button class="btn small danger" type="button" data-delete="${esc(h.id)}"
                  aria-label="Excluir feriado ${esc(h.name)}">Excluir</button></td>`
              : ''
          }
        </tr>`,
        )
        .join('')}</tbody>
    </table>`;
}

const formTemplate = () => `
  <form id="holiday-form" class="card" novalidate>
    <div class="card-head"><h2>Cadastrar feriado</h2></div>
    ${ui.errorBox()}
    <div class="form-grid">
      <label>Data <input type="date" name="date" required></label>
      <label>Nome <input name="name" required placeholder="Ex.: Aniversário da cidade"></label>
      <label>Abrangência <select name="scope">${ui.options(C.HOLIDAY_SCOPE_LABELS, C.HOLIDAY_SCOPES.NATIONAL)}</select></label>
    </div>
    <p class="hint">No dia do feriado a jornada prevista de todos os colaboradores é zero: sem registro não vira falta e
      quem trabalhar recebe as horas como crédito.</p>
    <div class="actions"><button class="btn primary" type="submit">Cadastrar</button></div>
  </form>`;

export async function render(root, ctx) {
  const { isAdmin } = ctx;
  let year = String(new Date().getFullYear());
  let holidays = [];

  root.innerHTML = `
    <header class="page-head">
      <div><h1>Feriados</h1><p class="muted">Nacionais, estaduais e municipais. Zeram a jornada prevista do dia.</p></div>
      <label class="inline">Ano <input type="number" id="year-picker" min="2000" max="2100" value="${year}"></label>
    </header>
    ${isAdmin ? formTemplate() : ''}
    <section class="card" data-list></section>`;

  const listHost = root.querySelector('[data-list]');
  const drawRows = () => {
    listHost.innerHTML = listTemplate(holidays, isAdmin, year);
  };
  const drawList = () =>
    ui.load(listHost, api.listHolidays, (data) => {
      holidays = data.holidays;
      drawRows();
    });

  root.querySelector('#year-picker').addEventListener('change', (ev) => {
    year = ev.target.value;
    drawRows();
  });

  root.querySelector('#holiday-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const res = await ui.submit(form, () => api.createHoliday(ui.formValues(form)));
    if (!res) return;
    ui.toast(MSG.holidaySaved);
    form.reset();
    year = res.holiday.date.slice(0, 4);
    root.querySelector('#year-picker').value = year;
    await drawList();
  });

  listHost.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-delete]');
    if (!btn) return;
    const holiday = holidays.find((h) => h.id === btn.dataset.delete);
    ui.guard(async () => {
      const ok = await ui.confirm(MSG.confirmDeleteHoliday(holiday.name, time.formatDateBR(holiday.date)), {
        confirmLabel: 'Excluir',
        danger: true,
      });
      if (!ok) return;
      await api.deleteHoliday(holiday.id);
      ui.toast(MSG.holidayDeleted);
      await drawList();
    });
  });

  await drawList();
}
