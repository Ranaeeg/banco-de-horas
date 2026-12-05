/* Middlewares HTTP: sessão por cookie, autenticação, exigência de JSON e o tratador único de erros. */
import { MSG } from '../../../shared/constants.js';
import { AppError, forbidden, unauthorized } from '../errors.js';
import { hashToken } from '../services/auth.js';
import { isAdmin } from '../services/policy.js';

export const SESSION_COOKIE = 'bh_session';
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

export function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const i = part.indexOf('=');
        return i < 0 ? [part, ''] : [part.slice(0, i), decodeURIComponent(part.slice(i + 1))];
      }),
  );
}

export const sessionToken = (req) => parseCookies(req.headers.cookie)[SESSION_COOKIE] || '';
export const sessionTokenHash = (req) => {
  const token = sessionToken(req);
  return token ? hashToken(token) : '';
};

export function cookieOptions(config, expiresAt) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.cookieSecure,
    path: '/',
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

/** Anexa req.user quando há sessão válida (não bloqueia; quem bloqueia é requireAuth). */
export const loadUser = (auth) => (req, _res, next) => {
  req.user = auth.authenticate(sessionToken(req));
  next();
};

export function requireAuth(req, _res, next) {
  if (!req.user) throw unauthorized();
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) throw unauthorized();
  if (!isAdmin(req.user)) throw forbidden();
  next();
}

/**
 * Alterações só com JSON: um formulário HTML de outro site não consegue enviar application/json sem
 * preflight de CORS. Somado ao cookie SameSite=Strict, protege contra CSRF.
 */
export function requireJson(req, _res, next) {
  if (BODY_METHODS.has(req.method) && !req.is('application/json')) throw new AppError(415, MSG.jsonRequired);
  next();
}

export const notFoundApi = () => {
  throw new AppError(404, MSG.routeNotFound);
};

/** Tratador único: mantém o status pretendido e converte o desconhecido em 500 sem detalhes ao cliente. */
export const errorHandler = (logger) => (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.set(err.headers);
    return res.status(err.status).json({ errors: err.errors });
  }
  // Erros do body-parser do Express (JSON malformado, corpo grande demais) já trazem status 4xx.
  if (err && err.type && Number.isInteger(err.status) && err.status < 500) {
    return res.status(err.status).json({ errors: [MSG.badRequest] });
  }
  logger.error(`${req.method} ${req.originalUrl} falhou`, err);
  return res.status(500).json({ errors: [MSG.internalError] });
};
