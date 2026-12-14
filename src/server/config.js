/* Configuração lida do ambiente (.env). Único lugar que conhece process.env. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const DEFAULTS = Object.freeze({
  PORT: 3000,
  HOST: '127.0.0.1',
  DB_PATH: 'data/banco-de-horas.db',
  BACKUP_DIR: 'data/backups',
  BACKUP_KEEP: 30,
  TZ: 'America/Sao_Paulo',
  SESSION_TTL_HOURS: 12,
  LOGIN_MAX_ATTEMPTS: 5,
  LOGIN_WINDOW_MINUTES: 15,
  BCRYPT_ROUNDS: 12,
  LOG_LEVEL: 'info',
  IDLE_SHUTDOWN_MINUTES: 3,
});

function intFrom(env, name) {
  const raw = env[name];
  if (raw === undefined || raw === '') return DEFAULTS[name];
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0)
    throw new Error(`Configuração inválida: ${name}=${raw} (esperado inteiro positivo).`);
  return value;
}

const MS_PER_MINUTE = 60_000;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

function idleTimeoutFrom(env, enabled) {
  if (!enabled) return 0;
  const raw = env.IDLE_SHUTDOWN_MINUTES;
  const minutes = raw?.trim() ? Number(raw) : env.NODE_ENV === 'test' ? 0 : DEFAULTS.IDLE_SHUTDOWN_MINUTES;
  const ms = Math.round(minutes * MS_PER_MINUTE);
  if (!Number.isFinite(ms) || minutes < 0 || ms > MAX_TIMEOUT_MS || (minutes > 0 && ms === 0)) {
    throw new Error('Configuração inválida: IDLE_SHUTDOWN_MINUTES fora do intervalo aceito.');
  }
  return ms;
}

/** Monta a configuração a partir de um objeto de ambiente (process.env por padrão; os testes passam o seu). */
export function loadConfig(env = process.env, { idleShutdown = false } = {}) {
  const production = env.NODE_ENV === 'production';
  const dbPath = env.DB_PATH || DEFAULTS.DB_PATH;
  return Object.freeze({
    production,
    idleShutdownMs: idleTimeoutFrom(env, idleShutdown),
    port: env.PORT === '0' ? 0 : intFrom(env, 'PORT'),
    host: env.HOST || DEFAULTS.HOST,
    // ":memory:" é aceito para testes; caminhos relativos partem da raiz do projeto.
    dbPath: dbPath === ':memory:' ? dbPath : path.resolve(ROOT_DIR, dbPath),
    timeZone: env.TZ || DEFAULTS.TZ,
    backupDir: path.resolve(ROOT_DIR, env.BACKUP_DIR || DEFAULTS.BACKUP_DIR),
    backupKeep: intFrom(env, 'BACKUP_KEEP'),
    sessionTtlMs: intFrom(env, 'SESSION_TTL_HOURS') * 60 * 60 * 1000,
    loginMaxAttempts: intFrom(env, 'LOGIN_MAX_ATTEMPTS'),
    loginWindowMs: intFrom(env, 'LOGIN_WINDOW_MINUTES') * 60 * 1000,
    bcryptRounds: intFrom(env, 'BCRYPT_ROUNDS'),
    // Cookie "Secure" só funciona em HTTPS; em produção atrás de HTTPS deve ficar ligado.
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : production,
    logLevel: env.LOG_LEVEL || DEFAULTS.LOG_LEVEL,
  });
}
