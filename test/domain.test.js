/* Testes unitários das regras de domínio compartilhadas (shared/): tempo, cálculo e validações. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as calc from '../shared/calc.js';
import { C, MSG } from '../shared/constants.js';
import * as time from '../shared/time.js';
import { validateEntry, validateHoliday, validateReason, validateUser } from '../shared/validation.js';

const user = {
  id: 'u1',
  dailyMinutes: 480,
  startDate: '2026-12-01',
  initialBalanceMinutes: 0,
  workdays: [...C.DEFAULT_WORKDAYS],
};
const entry = (date, clockIn, breakStart, breakEnd, clockOut, dayType = C.DAY_TYPES.WORK) => ({
  userId: 'u1',
  date,
  dayType,
  clockIn,
  breakStart,
  breakEnd,
  clockOut,
  activities: '',
});
// 2026-12-01 é terça-feira; 2026-12-05 é sábado.
const TODAY = '2026-12-04';

describe('tempo', () => {
  test('formata duração com sinal para positivo e negativo', () => {
    assert.equal(time.formatDuration(485), '8h05');
    assert.equal(time.formatDuration(30, true), '+0h30');
    assert.equal(time.formatDuration(-90, true), '-1h30');
  });
  test('interpreta saldo inicial +HH:MM / -HH:MM e rejeita formato inválido', () => {
    assert.equal(time.parseDuration('+02:30'), 150);
    assert.equal(time.parseDuration('-1:00'), -60);
    assert.equal(time.parseDuration('2h'), null);
  });
  test('semana começa na segunda-feira, inclusive quando a data é domingo', () => {
    assert.equal(time.startOfWeek('2026-12-06'), '2026-11-30');
    assert.equal(time.startOfWeek('2026-12-02'), '2026-11-30');
    assert.equal(time.endOfWeek('2026-12-02'), '2026-12-06');
  });
  test('fim do mês respeita fevereiro e anos bissextos', () => {
    assert.equal(time.endOfMonth('2028-02-10'), '2028-02-29');
    assert.equal(time.endOfMonth('2026-02-10'), '2026-02-28');
  });
  test('rejeita data ISO inexistente', () => {
    assert.equal(time.isISODate('2026-02-30'), false);
    assert.equal(time.isISODate('2026-02-28'), true);
  });
});

describe('cálculo de horas e saldo', () => {
  test('calcula horas trabalhadas descontando o intervalo', () => {
    assert.equal(calc.workedMinutes(entry('2026-12-01', '08:00', '12:00', '13:00', '17:00')), 480);
  });
  test('calcula horas trabalhadas sem intervalo', () => {
    assert.equal(calc.workedMinutes(entry('2026-12-01', '09:00', null, null, '15:30')), 390);
  });
  test('jornada em andamento conta até agora e para de contar durante o intervalo', () => {
    assert.equal(calc.workedMinutes(entry(TODAY, '08:00', null, null, null), 10 * 60), 120);
    assert.equal(calc.workedMinutes(entry(TODAY, '08:00', '12:00', null, null), 12 * 60 + 40), 240);
  });
  test('dia passado sem saída não soma horas e fica marcado como incompleto', () => {
    const e = entry('2026-12-02', '08:00', null, null, null);
    assert.equal(calc.workedMinutes(e), 0);
    assert.equal(calc.dayResult(user, e.date, e, TODAY).status, C.STATUS.INCOMPLETE);
  });
  test('saldo do dia é positivo com hora extra e negativo com saída antecipada', () => {
    assert.equal(
      calc.dayResult(user, '2026-12-01', entry('2026-12-01', '08:00', '12:00', '13:00', '18:00'), TODAY).balance,
      60,
    );
    assert.equal(
      calc.dayResult(user, '2026-12-02', entry('2026-12-02', '08:00', '12:00', '13:00', '15:30'), TODAY).balance,
      -90,
    );
  });
  test('dia útil passado sem registro conta como falta (saldo negativo da jornada)', () => {
    assert.equal(calc.dayResult(user, '2026-12-03', null, TODAY).balance, -480);
  });
  test('folga/feriado não gera débito e trabalho no fim de semana é todo crédito', () => {
    const off = entry('2026-12-03', null, null, null, null, C.DAY_TYPES.OFF);
    assert.equal(calc.dayResult(user, '2026-12-03', off, TODAY).balance, 0);
    assert.equal(
      calc.dayResult(user, '2026-12-05', entry('2026-12-05', '09:00', null, null, '11:00'), '2026-12-05').balance,
      120,
    );
  });
  test('dia de hoje só entra no saldo após a saída', () => {
    const open = calc.dayResult(user, TODAY, entry(TODAY, '08:00', null, null, null), TODAY, 600);
    assert.deepEqual([open.counted, open.pending, open.balance], [false, true, 0]);
    const closed = calc.dayResult(user, TODAY, entry(TODAY, '08:00', null, null, '17:00'), TODAY, 1100);
    assert.deepEqual([closed.counted, closed.balance], [true, 60]);
  });
  test('dias antes do início do banco de horas não contam', () => {
    assert.equal(calc.dayResult(user, '2026-11-30', null, TODAY).counted, false);
  });
  test('saldo acumulado soma saldo inicial e todos os dias fechados', () => {
    const u = { ...user, initialBalanceMinutes: 30 };
    const entries = [
      entry('2026-12-01', '08:00', '12:00', '13:00', '18:00'), // +60
      entry('2026-12-02', '08:00', '12:00', '13:00', '17:00'), //   0
      entry('2026-12-03', '08:00', '12:00', '13:00', '16:00'), // -60
      entry(TODAY, '08:00', null, null, null), // em andamento: não conta
    ];
    assert.equal(calc.accumulatedBalance(u, entries, TODAY, TODAY), 30);
  });
  test('totais do período ignoram o dia em andamento e o reportam à parte', () => {
    const entries = [entry('2026-12-01', '08:00', null, null, '16:00'), entry(TODAY, '08:00', null, null, null)];
    const t = calc.totals(calc.periodRows(user, entries, '2026-12-01', TODAY, TODAY, 600));
    assert.deepEqual([t.worked, t.expected, t.pendingWorked], [480, 3 * 480, 120]);
  });
  test('sequência de batidas: entrada, intervalo, retorno e saída', () => {
    assert.deepEqual(calc.nextPunches(null, true), ['clockIn']);
    assert.deepEqual(calc.nextPunches(entry(TODAY, '08:00', null, null, null), true), ['breakStart', 'clockOut']);
    assert.deepEqual(calc.nextPunches(entry(TODAY, '08:00', '12:00', null, null), true), ['breakEnd']);
    assert.deepEqual(calc.nextPunches(entry(TODAY, '08:00', '12:00', '13:00', null), true), ['clockOut']);
    assert.deepEqual(calc.nextPunches(entry(TODAY, '08:00', '12:00', '13:00', '17:00'), true), ['returnIn']);
  });
});

describe('feriados e dias de trabalho configuráveis', () => {
  const holidays = new Map([['2026-12-03', 'Feriado municipal']]);

  test('feriado zera a jornada prevista: dia sem registro não vira falta', () => {
    const r = calc.dayResult(user, '2026-12-03', null, TODAY, null, holidays);
    assert.deepEqual([r.expected, r.balance, r.holiday], [0, 0, 'Feriado municipal']);
  });
  test('trabalho em feriado conta inteiro como crédito', () => {
    const r = calc.dayResult(
      user,
      '2026-12-03',
      entry('2026-12-03', '08:00', null, null, '12:00'),
      TODAY,
      null,
      holidays,
    );
    assert.equal(r.balance, 240);
  });
  test('feriado entra no saldo acumulado', () => {
    // 01 e 02 com jornada cheia; 03 é feriado sem registro: saldo zero em vez de -8h.
    const entries = [
      entry('2026-12-01', '08:00', null, null, '16:00'),
      entry('2026-12-02', '08:00', null, null, '16:00'),
    ];
    assert.equal(calc.accumulatedBalance(user, entries, '2026-12-03', TODAY, holidays), 0);
    assert.equal(calc.accumulatedBalance(user, entries, '2026-12-03', TODAY), -480);
  });
  test('usuário com escala de terça a sábado tem jornada no sábado e não na segunda', () => {
    const u = { ...user, workdays: [2, 3, 4, 5, 6] };
    assert.equal(calc.expectedMinutes(u, '2026-12-05', null), 480); // sábado
    assert.equal(calc.expectedMinutes(u, '2026-11-30', null), 0); // segunda
    assert.equal(calc.dayResult(u, '2026-12-05', null, '2026-12-07').balance, -480);
  });
});

describe('validação de registros', () => {
  test('aceita registro completo e válido', () => {
    assert.deepEqual(validateEntry(entry('2026-12-01', '08:00', '12:00', '13:00', '17:00'), TODAY), []);
  });
  test('não permite saída anterior à entrada', () => {
    assert.deepEqual(validateEntry(entry('2026-12-01', '13:00', null, null, '12:00'), TODAY), [
      MSG.order('Saída (12:00)', 'Entrada (13:00)'),
    ]);
  });
  test('não permite intervalo fora da jornada nem fim de intervalo antes do início', () => {
    assert.equal(validateEntry(entry('2026-12-01', '08:00', '13:00', '12:00', '17:00'), TODAY).length, 1);
    assert.equal(validateEntry(entry('2026-12-01', '08:00', '12:00', '13:00', '12:30'), TODAY).length, 1);
  });
  test('exige entrada antes de saída e fim de intervalo antes da saída', () => {
    assert.deepEqual(validateEntry(entry('2026-12-01', null, null, null, '17:00'), TODAY), [MSG.needClockIn]);
    assert.deepEqual(validateEntry(entry('2026-12-01', '08:00', '12:00', null, '17:00'), TODAY), [MSG.needBreakEnd]);
  });
  test('não permite lançar horários em data futura', () => {
    assert.deepEqual(validateEntry(entry('2026-12-10', '08:00', null, null, null), TODAY), [MSG.futureTimes]);
    assert.deepEqual(validateEntry(entry('2026-12-10', null, null, null, null, C.DAY_TYPES.OFF), TODAY), []);
  });
  test('rejeita horário com formato inválido e tipo de dia desconhecido', () => {
    assert.equal(validateEntry(entry('2026-12-01', '25:00', null, null, null), TODAY).length, 1);
    assert.deepEqual(validateEntry(entry('2026-12-01', null, null, null, null, 'feriado'), TODAY), [
      MSG.invalidDayType,
    ]);
  });
  test('rejeita data inexistente', () => {
    assert.deepEqual(validateEntry(entry('2026-02-30', null, null, null, null), TODAY), [MSG.invalidDate]);
  });
});

describe('validação de usuários, feriados e motivos', () => {
  const validUser = {
    id: 'x',
    name: 'Maria Silva',
    email: 'maria@empresa.com',
    jobTitle: 'Analista',
    department: '',
    dailyMinutes: 480,
    startDate: '2026-12-01',
    initialBalanceMinutes: 0,
    access: C.ACCESS.ADMIN,
    workdays: [1, 2, 3, 4, 5],
  };
  test('cadastro de usuário válido não tem erros', () => {
    assert.deepEqual(validateUser(validUser, [], { password: 'segredo1', requirePassword: true }), []);
  });
  test('cadastro rejeita e-mail duplicado, senha curta e carga horária inválida', () => {
    const others = [{ ...validUser, id: 'y', email: 'maria@empresa.com' }];
    const errors = validateUser({ ...validUser, dailyMinutes: 0 }, others, { password: '123', requirePassword: true });
    assert.deepEqual(errors, [MSG.emailTaken, MSG.passwordShort(C.MIN_PASSWORD_LENGTH), MSG.dailyInvalid]);
  });
  test('não permite remover o perfil do último administrador', () => {
    assert.deepEqual(validateUser({ ...validUser, access: C.ACCESS.USER }, [validUser]), [MSG.lastAdmin]);
  });
  test('dias de trabalho: exige ao menos um, sem repetição e entre domingo (0) e sábado (6)', () => {
    assert.deepEqual(validateUser({ ...validUser, workdays: [] }, []), [MSG.workdaysInvalid]);
    assert.deepEqual(validateUser({ ...validUser, workdays: [1, 1] }, []), [MSG.workdaysInvalid]);
    assert.deepEqual(validateUser({ ...validUser, workdays: [7] }, []), [MSG.workdaysInvalid]);
    assert.deepEqual(validateUser({ ...validUser, workdays: [0, 6] }, []), []);
  });
  test('feriado exige data válida e livre, nome e abrangência conhecida', () => {
    const ok = { date: '2026-12-25', name: 'Natal', scope: C.HOLIDAY_SCOPES.NATIONAL };
    assert.deepEqual(validateHoliday(ok, []), []);
    assert.deepEqual(validateHoliday(ok, [ok]), [MSG.holidayTaken]);
    assert.deepEqual(validateHoliday({ date: 'x', name: ' ', scope: 'mundial' }, []), [
      MSG.invalidDate,
      MSG.holidayNameRequired,
      MSG.holidayScopeInvalid,
    ]);
  });
  test('motivo de ajuste precisa de um texto mínimo', () => {
    assert.deepEqual(validateReason('Esqueci de bater a saída'), []);
    assert.deepEqual(validateReason('ok'), [MSG.reasonRequired(C.MIN_REASON_LENGTH)]);
  });
});
