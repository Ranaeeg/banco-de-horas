/* Testes das regras de negócio (domínio + serviços). Executados por tests/index.html. */
(function (BH) {
  'use strict';

  const { C, time, calc, validation } = BH;
  const results = [];

  function test(name, fn) {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (err) {
      results.push({ name, ok: false, error: err.message });
    }
  }

  function eq(actual, expected, msg = '') {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e) throw new Error(`${msg} esperado ${e}, obtido ${a}`);
  }

  const user = { id: 'u1', dailyMinutes: 480, startDate: '2026-12-01', initialBalanceMinutes: 0 };
  const entry = (date, clockIn, breakStart, breakEnd, clockOut, dayType = C.DAY_TYPES.WORK) => ({
    userId: 'u1', date, dayType, clockIn, breakStart, breakEnd, clockOut, activities: '',
  });
  // 2026-12-01 é terça-feira; 2026-12-05 é sábado.
  const TODAY = '2026-12-04';

  // ---- Tempo ----
  test('formata duração com sinal para positivo e negativo', () => {
    eq(time.formatDuration(485), '8h05');
    eq(time.formatDuration(30, true), '+0h30');
    eq(time.formatDuration(-90, true), '-1h30');
  });
  test('interpreta saldo inicial +HH:MM / -HH:MM e rejeita formato inválido', () => {
    eq(time.parseDuration('+02:30'), 150);
    eq(time.parseDuration('-1:00'), -60);
    eq(time.parseDuration('2h'), null);
  });
  test('semana começa na segunda-feira, inclusive quando a data é domingo', () => {
    eq(time.startOfWeek('2026-12-06'), '2026-11-30');
    eq(time.startOfWeek('2026-12-02'), '2026-11-30');
    eq(time.endOfWeek('2026-12-02'), '2026-12-06');
  });
  test('fim do mês respeita fevereiro e anos bissextos', () => {
    eq(time.endOfMonth('2028-02-10'), '2028-02-29');
    eq(time.endOfMonth('2026-02-10'), '2026-02-28');
  });
  test('rejeita data ISO inexistente', () => {
    eq(time.isISODate('2026-02-30'), false);
    eq(time.isISODate('2026-02-28'), true);
  });

  // ---- Cálculo de horas ----
  test('calcula horas trabalhadas descontando o intervalo', () => {
    eq(calc.workedMinutes(entry('2026-12-01', '08:00', '12:00', '13:00', '17:00')), 480);
  });
  test('calcula horas trabalhadas sem intervalo', () => {
    eq(calc.workedMinutes(entry('2026-12-01', '09:00', null, null, '15:30')), 390);
  });
  test('jornada em andamento conta até agora e para de contar durante o intervalo', () => {
    eq(calc.workedMinutes(entry(TODAY, '08:00', null, null, null), 10 * 60), 120);
    eq(calc.workedMinutes(entry(TODAY, '08:00', '12:00', null, null), 12 * 60 + 40), 240);
  });
  test('dia passado sem saída não soma horas e fica marcado como incompleto', () => {
    const e = entry('2026-12-02', '08:00', null, null, null);
    eq(calc.workedMinutes(e), 0);
    eq(calc.dayResult(user, e.date, e, TODAY).status, C.STATUS.INCOMPLETE);
  });
  test('saldo do dia é positivo com hora extra e negativo com saída antecipada', () => {
    eq(calc.dayResult(user, '2026-12-01', entry('2026-12-01', '08:00', '12:00', '13:00', '18:00'), TODAY).balance, 60);
    eq(calc.dayResult(user, '2026-12-02', entry('2026-12-02', '08:00', '12:00', '13:00', '15:30'), TODAY).balance, -90);
  });
  test('dia útil passado sem registro conta como falta (saldo negativo da jornada)', () => {
    eq(calc.dayResult(user, '2026-12-03', null, TODAY).balance, -480);
  });
  test('folga/feriado não gera débito e trabalho no fim de semana é todo crédito', () => {
    eq(calc.dayResult(user, '2026-12-03', entry('2026-12-03', null, null, null, null, C.DAY_TYPES.OFF), TODAY).balance, 0);
    eq(calc.dayResult(user, '2026-12-05', entry('2026-12-05', '09:00', null, null, '11:00'), '2026-12-05').balance, 120);
  });
  test('dia de hoje só entra no saldo após a saída', () => {
    const open = calc.dayResult(user, TODAY, entry(TODAY, '08:00', null, null, null), TODAY, 600);
    eq([open.counted, open.pending, open.balance], [false, true, 0]);
    const closed = calc.dayResult(user, TODAY, entry(TODAY, '08:00', null, null, '17:00'), TODAY, 1100);
    eq([closed.counted, closed.balance], [true, 60]);
  });
  test('dias antes do início do banco de horas não contam', () => {
    eq(calc.dayResult(user, '2026-11-30', null, TODAY).counted, false);
  });
  test('saldo acumulado soma saldo inicial e todos os dias fechados', () => {
    const u = { ...user, initialBalanceMinutes: 30 };
    const entries = [
      entry('2026-12-01', '08:00', '12:00', '13:00', '18:00'), // +60
      entry('2026-12-02', '08:00', '12:00', '13:00', '17:00'), //   0
      entry('2026-12-03', '08:00', '12:00', '13:00', '16:00'), // -60
      entry(TODAY, '08:00', null, null, null), // em andamento: não conta
    ];
    eq(calc.accumulatedBalance(u, entries, TODAY, TODAY), 30);
  });
  test('totais do período ignoram o dia em andamento e o reportam à parte', () => {
    const rows = calc.periodRows(user, [entry('2026-12-01', '08:00', null, null, '16:00'), entry(TODAY, '08:00', null, null, null)],
      '2026-12-01', TODAY, TODAY, 600);
    const t = calc.totals(rows);
    eq([t.worked, t.expected, t.pendingWorked], [480, 3 * 480, 120]);
  });
  test('sequência de batidas: entrada, intervalo, retorno e saída', () => {
    eq(calc.nextPunches(null, true), ['clockIn']);
    eq(calc.nextPunches(entry(TODAY, '08:00', null, null, null), true), ['breakStart', 'clockOut']);
    eq(calc.nextPunches(entry(TODAY, '08:00', '12:00', null, null), true), ['breakEnd']);
    eq(calc.nextPunches(entry(TODAY, '08:00', '12:00', '13:00', null), true), ['clockOut']);
    eq(calc.nextPunches(entry(TODAY, '08:00', '12:00', '13:00', '17:00'), true), []);
  });

  // ---- Validações ----
  test('aceita registro completo e válido', () => {
    eq(validation.validateEntry(entry('2026-12-01', '08:00', '12:00', '13:00', '17:00'), TODAY), []);
  });
  test('não permite saída anterior à entrada', () => {
    eq(validation.validateEntry(entry('2026-12-01', '13:00', null, null, '12:00'), TODAY).length, 1);
  });
  test('não permite intervalo fora da jornada nem fim de intervalo antes do início', () => {
    eq(validation.validateEntry(entry('2026-12-01', '08:00', '13:00', '12:00', '17:00'), TODAY).length, 1);
    eq(validation.validateEntry(entry('2026-12-01', '08:00', '12:00', '13:00', '12:30'), TODAY).length, 1);
  });
  test('exige entrada antes de saída e fim de intervalo antes da saída', () => {
    eq(validation.validateEntry(entry('2026-12-01', null, null, null, '17:00'), TODAY).length, 1);
    eq(validation.validateEntry(entry('2026-12-01', '08:00', '12:00', null, '17:00'), TODAY).length, 1);
  });
  test('não permite lançar horários em data futura', () => {
    eq(validation.validateEntry(entry('2026-12-10', '08:00', null, null, null), TODAY).length, 1);
    eq(validation.validateEntry(entry('2026-12-10', null, null, null, null, C.DAY_TYPES.OFF), TODAY), []);
  });
  test('rejeita horário com formato inválido', () => {
    eq(validation.validateEntry(entry('2026-12-01', '25:00', null, null, null), TODAY).length, 1);
  });

  const validUser = {
    id: 'x', name: 'Maria Silva', email: 'maria@empresa.com', jobTitle: 'Analista', department: '',
    dailyMinutes: 480, startDate: '2026-12-01', initialBalanceMinutes: 0, access: C.ACCESS.ADMIN,
  };
  test('cadastro de usuário válido não tem erros', () => {
    eq(validation.validateUser(validUser, [], { password: 'segredo1', requirePassword: true }), []);
  });
  test('cadastro rejeita e-mail duplicado, senha curta e carga horária inválida', () => {
    const others = [{ ...validUser, id: 'y', email: 'maria@empresa.com' }];
    const errors = validation.validateUser({ ...validUser, dailyMinutes: 0 }, others, { password: '123', requirePassword: true });
    eq(errors.length, 3);
  });
  test('não permite remover o perfil do último administrador', () => {
    const errors = validation.validateUser({ ...validUser, access: C.ACCESS.USER }, [validUser]);
    eq(errors, [BH.MSG.lastAdmin]);
  });

  // ---- Saída ----
  const failed = results.filter((r) => !r.ok);
  const out = document.getElementById('results');
  out.innerHTML = `
    <h1 id="summary" data-failed="${failed.length}">${failed.length ? `${failed.length} FALHA(S)` : 'TODOS OS TESTES PASSARAM'} — ${results.length} testes</h1>
    <ul>${results.map((r) => `<li class="${r.ok ? 'ok' : 'fail'}">${r.ok ? '✔' : '✘'} ${BH.ui ? BH.ui.esc(r.name) : r.name}${r.ok ? '' : ` — ${r.error}`}</li>`).join('')}</ul>`;
  document.title = failed.length ? 'FALHOU' : 'OK';
})(window.BH);
