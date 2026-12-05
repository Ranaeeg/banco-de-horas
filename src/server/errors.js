/* Erros da aplicação com o status HTTP pretendido. O tratador central converte todo o resto em 500. */
import { MSG } from '../../shared/constants.js';

export class AppError extends Error {
  constructor(status, errors, { headers = {} } = {}) {
    const list = Array.isArray(errors) ? errors : [errors];
    super(list.join(' '));
    this.name = 'AppError';
    this.status = status;
    this.errors = list;
    this.headers = headers;
  }
}

export const badRequest = (errors) => new AppError(400, errors);
export const unauthorized = () => new AppError(401, MSG.unauthorized);
export const forbidden = () => new AppError(403, MSG.forbidden);
export const notFound = (message = MSG.notFound) => new AppError(404, message);
export const conflict = (errors) => new AppError(409, errors);

/** Lança 400 se houver erros de validação. */
export function assertValid(errors) {
  if (errors.length) throw badRequest(errors);
}
