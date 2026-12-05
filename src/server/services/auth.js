/* Autenticação: senha com bcrypt, sessão no servidor (hash do token no banco) e limite de tentativas. */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { MSG } from '../../../shared/constants.js';
import { AppError } from '../errors.js';
import { createLoginLimiter } from './loginLimiter.js';
import { publicUser } from './policy.js';

const TOKEN_BYTES = 32;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/** Hash da versão só-navegador (ADR 0001): SHA-256 em hexadecimal de "sal:senha". */
export const legacySha256 = (salt, password) =>
  crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');

export function createAuthService({ repos, clock, config }) {
  const limiter = createLoginLimiter({
    maxAttempts: config.loginMaxAttempts,
    windowMs: config.loginWindowMs,
    clock,
  });
  // Hash fixo usado quando o e-mail não existe, para o tempo de resposta não revelar quem tem conta.
  const dummyHash = bcrypt.hashSync('senha-inexistente', config.bcryptRounds);

  const hashPassword = (password) => bcrypt.hash(password, config.bcryptRounds);

  /** Verifica a senha; usuários importados com hash antigo são regravados em bcrypt puro no primeiro acesso. */
  async function verifyPassword(user, password) {
    if (!user.legacySalt) return bcrypt.compare(password, user.passwordHash);
    const ok = await bcrypt.compare(legacySha256(user.legacySalt, password), user.passwordHash);
    if (!ok) return false;
    const upgraded = { ...user, passwordHash: await hashPassword(password), legacySalt: null };
    repos.users.update(upgraded);
    return true;
  }

  function createSession(userId) {
    const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
    const now = clock.now();
    const expiresAt = new Date(now.getTime() + config.sessionTtlMs);
    repos.sessions.removeExpired(now.toISOString());
    repos.sessions.insert({
      tokenHash: hashToken(token),
      userId,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    });
    return { token, expiresAt };
  }

  async function login(email, password, ip) {
    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    const wait = limiter.retryAfterMs(ip, cleanEmail);
    if (wait > 0) {
      throw new AppError(429, MSG.tooManyAttempts(Math.ceil(wait / MS_PER_MINUTE)), {
        headers: { 'Retry-After': String(Math.ceil(wait / MS_PER_SECOND)) },
      });
    }
    const user = cleanEmail ? repos.users.findByEmail(cleanEmail) : null;
    const ok = user
      ? await verifyPassword(user, String(password ?? ''))
      : await bcrypt.compare(String(password ?? ''), dummyHash).then(() => false);
    if (!ok) {
      limiter.recordFailure(ip, cleanEmail);
      throw new AppError(401, MSG.loginFailed);
    }
    limiter.reset(ip, cleanEmail);
    return { user: publicUser(repos.users.findById(user.id)), session: createSession(user.id) };
  }

  /** Usuário dono do token, ou null se a sessão não existe ou expirou. */
  function authenticate(token) {
    if (!token) return null;
    const session = repos.sessions.findValid(hashToken(token), clock.now().toISOString());
    if (!session) return null;
    return repos.users.findById(session.userId);
  }

  const logout = (token) => {
    if (token) repos.sessions.remove(hashToken(token));
  };

  return Object.freeze({ hashPassword, login, authenticate, logout, createSession });
}
