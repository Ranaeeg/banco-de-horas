/* Cadastro de feriados (leitura para todos os usuários autenticados; alteração só por administradores). */
import crypto from 'node:crypto';
import { MSG } from '../../../shared/constants.js';
import { validateHoliday } from '../../../shared/validation.js';
import { assertValid, notFound } from '../errors.js';
import { assertAdmin } from './policy.js';

const text = (v) => (typeof v === 'string' ? v.trim() : '');

export function createHolidayService({ repos, clock }) {
  const list = () => repos.holidays.list();

  function create(actor, body) {
    assertAdmin(actor);
    const source = body && typeof body === 'object' ? body : {};
    const holiday = { date: text(source.date), name: text(source.name), scope: text(source.scope) };
    assertValid(validateHoliday(holiday, repos.holidays.list()));
    return repos.holidays.insert({ ...holiday, id: crypto.randomUUID(), createdAt: clock.now().toISOString() });
  }

  function remove(actor, id) {
    assertAdmin(actor);
    if (!repos.holidays.remove(id)) throw notFound();
  }

  return Object.freeze({ list, create, remove });
}
