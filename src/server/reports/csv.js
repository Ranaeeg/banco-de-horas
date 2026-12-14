/* Relatório em CSV com ";" e BOM UTF-8, para abrir corretamente no Excel em português. */
import { returnsText } from '../../../shared/calc.js';
import { C } from '../../../shared/constants.js';
import * as time from '../../../shared/time.js';

const BOM = '\uFEFF';
const csvCell = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;

export function reportToCsv(rep) {
  const header = [
    'Data',
    'Dia da semana',
    'Tipo',
    'Entrada',
    'Início intervalo',
    'Fim intervalo',
    'Saída',
    'Trabalhado',
    'Previsto',
    'Saldo',
    'Situação',
    'Atividades',
    'Retornos',
  ];
  const lines = rep.rows.map((r) => {
    const e = r.entry || {};
    return [
      time.formatDateBR(r.date),
      time.weekdayName(r.date),
      e.dayType ? C.DAY_TYPE_LABELS[e.dayType] : '',
      e.clockIn,
      e.breakStart,
      e.breakEnd,
      e.clockOut,
      time.formatDuration(r.worked),
      time.formatDuration(r.expected),
      r.counted ? time.formatDuration(r.balance, true) : '',
      r.situation,
      e.activities,
      returnsText(e),
    ];
  });
  const meta = [['Colaborador', rep.user.name], ['Cargo', rep.user.jobTitle], ['Período', rep.period.title], []];
  const footer = [
    [],
    ['Total trabalhado', time.formatDuration(rep.totals.worked)],
    ['Total previsto', time.formatDuration(rep.totals.expected)],
    ['Saldo do período', time.formatDuration(rep.totals.balance, true)],
    ['Banco acumulado', time.formatDuration(rep.accumulated, true)],
  ];
  const all = [...meta, header, ...lines, ...footer];
  return `${BOM}${all.map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
}

/** Nome de arquivo seguro: relatorio-<tipo>-<inicio>-<nome>.<ext> */
export function reportFilename(rep, ext) {
  const name = rep.user.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\W+/g, '_');
  return `relatorio-${rep.type}-${rep.period.from}-${name}.${ext}`;
}
