/* Relatório em PDF gerado no servidor (pdfkit, JS puro). Mesmo conteúdo da tela: resumo, horários e atividades. */
import PDFDocument from 'pdfkit';
import { returnsOf, workedMinutes } from '../../../shared/calc.js';
import { C } from '../../../shared/constants.js';
import * as time from '../../../shared/time.js';

const MARGIN = 40;
const FONT = 'Helvetica';
const FONT_BOLD = 'Helvetica-Bold';
const COLORS = Object.freeze({ text: '#111827', muted: '#6b7280', pos: '#0f7a45', neg: '#c0262d', line: '#d1d5db' });
const ROW_HEIGHT = 16;
const COLUMNS = Object.freeze([
  { title: 'Data', width: 78 },
  { title: 'Entrada', width: 50 },
  { title: 'Intervalo', width: 74 },
  { title: 'Saída', width: 46 },
  { title: 'Trabalhado', width: 62 },
  { title: 'Previsto', width: 54 },
  { title: 'Saldo', width: 52 },
  { title: 'Situação', width: 99 },
]);

const balanceColor = (min) => (min > 0 ? COLORS.pos : min < 0 ? COLORS.neg : COLORS.muted);

function cells(r) {
  const e = r.entry || {};
  const brk = e.breakStart ? `${e.breakStart}–${e.breakEnd || '…'}` : '—';
  return [
    `${time.formatDateBR(r.date)} ${time.weekdayName(r.date).slice(0, 3)}`,
    e.clockIn || '--:--',
    brk,
    e.clockOut || '--:--',
    time.formatDuration(r.worked),
    time.formatDuration(r.expected),
    r.counted ? time.formatDuration(r.balance, true) : '—',
    r.situation,
  ];
}

/** Linha complementar de um retorno: horários e duração nas colunas já existentes. */
function returnCells(r) {
  const minutes = r.end ? workedMinutes({ clockIn: '00:00', clockOut: '00:00', returns: [r] }) : null;
  return ['   retorno', r.start, '', r.end || '…', minutes === null ? '—' : time.formatDuration(minutes), '', '', ''];
}

function drawRow(doc, values, { bold = false, colors = [] } = {}) {
  const y = doc.y;
  let x = MARGIN;
  doc.font(bold ? FONT_BOLD : FONT).fontSize(8.5);
  values.forEach((value, i) => {
    doc.fillColor(colors[i] || COLORS.text).text(String(value), x + 2, y + 4, {
      width: COLUMNS[i].width - 4,
      height: ROW_HEIGHT,
      ellipsis: true,
      lineBreak: false,
    });
    x += COLUMNS[i].width;
  });
  const right = MARGIN + COLUMNS.reduce((s, c) => s + c.width, 0);
  doc
    .moveTo(MARGIN, y + ROW_HEIGHT)
    .lineTo(right, y + ROW_HEIGHT)
    .strokeColor(COLORS.line)
    .lineWidth(0.5)
    .stroke();
  doc.x = MARGIN;
  doc.y = y + ROW_HEIGHT;
}

function ensureSpace(doc, needed, onNewPage) {
  if (doc.y + needed <= doc.page.height - MARGIN) return;
  doc.addPage();
  if (onNewPage) onNewPage();
}

function summary(doc, rep) {
  const items = [
    ['Horas trabalhadas', time.formatDuration(rep.totals.worked), COLORS.text],
    ['Horas previstas', time.formatDuration(rep.totals.expected), COLORS.text],
    ['Saldo do período', time.formatDuration(rep.totals.balance, true), balanceColor(rep.totals.balance)],
    [
      `Banco acumulado até ${time.formatDateBR(rep.accumulatedUntil)}`,
      time.formatDuration(rep.accumulated, true),
      balanceColor(rep.accumulated),
    ],
  ];
  const width = (doc.page.width - MARGIN * 2) / items.length;
  const y = doc.y;
  items.forEach(([label, value, color], i) => {
    const x = MARGIN + i * width;
    doc
      .font(FONT)
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(label, x, y, { width: width - 8 });
    doc
      .font(FONT_BOLD)
      .fontSize(14)
      .fillColor(color)
      .text(value, x, y + 22, { width: width - 8 });
  });
  doc.x = MARGIN;
  doc.y = y + 48;
}

/** Gera o PDF e devolve um Buffer. */
export function reportToPdf(rep) {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: `Relatório — ${rep.period.title}` } });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const { user } = rep;
  doc
    .font(FONT_BOLD)
    .fontSize(15)
    .fillColor(COLORS.text)
    .text(`Relatório ${C.REPORT_LABELS[rep.type].toLowerCase()} — ${rep.period.title}`);
  doc
    .font(FONT)
    .fontSize(9.5)
    .fillColor(COLORS.muted)
    .text(
      [user.name, user.jobTitle, user.department, `Jornada de ${time.formatDuration(user.dailyMinutes)}/dia`]
        .filter(Boolean)
        .join(' · '),
    );
  doc.text(`Gerado em ${time.formatDateTimeBR(rep.generatedAt)}`);
  doc.moveDown();
  summary(doc, rep);

  if (rep.totals.pendingWorked) {
    doc
      .font(FONT)
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text(
        `Hoje (em andamento): ${time.formatDuration(rep.totals.pendingWorked)} trabalhadas, ainda fora dos totais.`,
      );
    doc.moveDown(0.5);
  }

  const header = () =>
    drawRow(
      doc,
      COLUMNS.map((c) => c.title),
      { bold: true },
    );
  doc.font(FONT_BOLD).fontSize(11).fillColor(COLORS.text).text('Horários');
  doc.moveDown(0.3);
  header();
  rep.visibleRows.forEach((r) => {
    ensureSpace(doc, ROW_HEIGHT, header);
    const colors = [];
    colors[6] = r.counted ? balanceColor(r.balance) : COLORS.muted;
    drawRow(doc, cells(r), { colors });
    returnsOf(r.entry).forEach((ret) => {
      ensureSpace(doc, ROW_HEIGHT, header);
      drawRow(doc, returnCells(ret), { colors: Array(COLUMNS.length).fill(COLORS.muted) });
    });
  });
  ensureSpace(doc, ROW_HEIGHT);
  drawRow(
    doc,
    [
      'Total',
      '',
      '',
      '',
      time.formatDuration(rep.totals.worked),
      time.formatDuration(rep.totals.expected),
      time.formatDuration(rep.totals.balance, true),
      '',
    ],
    { bold: true, colors: [null, null, null, null, null, null, balanceColor(rep.totals.balance)] },
  );

  const activities = rep.visibleRows.filter((r) => r.entry && r.entry.activities);
  doc.moveDown();
  ensureSpace(doc, 40);
  doc.font(FONT_BOLD).fontSize(11).fillColor(COLORS.text).text('Atividades desenvolvidas', MARGIN);
  doc.moveDown(0.3);
  if (!activities.length) {
    doc.font(FONT).fontSize(9).fillColor(COLORS.muted).text('Nenhuma atividade registrada no período.');
  }
  activities.forEach((r) => {
    ensureSpace(doc, 30);
    doc
      .font(FONT_BOLD)
      .fontSize(9)
      .fillColor(COLORS.text)
      .text(`${time.weekdayName(r.date)}, ${time.formatDateBR(r.date)}`);
    doc.font(FONT).fontSize(9).fillColor(COLORS.text).text(r.entry.activities);
    doc.moveDown(0.5);
  });

  doc.end();
  return done;
}
