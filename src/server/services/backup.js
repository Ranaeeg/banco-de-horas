/*
 * Exportação e importação de backup .json.
 * Importa o formato da versão só-navegador (schemaVersion 1, ADR 0001), o 2 (sem retornos) e o atual (3).
 * Mescla: usuários são identificados pelo e-mail (os já existentes são mantidos como estão); registros do
 * backup substituem os do mesmo dia; feriados entram se a data estiver livre. Tudo numa transação.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { C, MSG } from '../../../shared/constants.js';
import { formatDateBR } from '../../../shared/time.js';
import { validateHoliday, validateUser } from '../../../shared/validation.js';
import { AppError, assertValid, badRequest } from '../errors.js';
import { entryFromBody, snapshot } from './entries.js';
import { assertAdmin, isAdmin } from './policy.js';

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const BCRYPT_RE = /^\$2[aby]\$\d{2}\$.{53}$/;

function assertShape(data) {
  const ok =
    data &&
    typeof data === 'object' &&
    C.BACKUP_VERSIONS.includes(data.schemaVersion) &&
    Array.isArray(data.users) &&
    data.users.length > 0 &&
    Array.isArray(data.entries) &&
    (data.holidays === undefined || Array.isArray(data.holidays));
  if (!ok) throw badRequest(MSG.importInvalid);
}

/** Perfil do usuário vindo do backup, com os padrões desta versão para o que não existia antes. */
const profileFrom = (u) => ({
  name: typeof u.name === 'string' ? u.name.trim() : '',
  email: typeof u.email === 'string' ? u.email.trim().toLowerCase() : '',
  jobTitle: typeof u.jobTitle === 'string' ? u.jobTitle.trim() : '',
  department: typeof u.department === 'string' ? u.department.trim() : '',
  dailyMinutes: u.dailyMinutes,
  startDate: u.startDate,
  initialBalanceMinutes: u.initialBalanceMinutes ?? 0,
  access: u.access,
  workdays: Array.isArray(u.workdays) ? u.workdays : [...C.DEFAULT_WORKDAYS],
});

/**
 * Senha do backup. v1 guarda SHA-256 (fraco): envolvemos em bcrypt e o usuário continua entrando com a
 * mesma senha; no primeiro login ela é regravada como bcrypt puro. v2 já traz bcrypt.
 */
async function passwordFrom(u, schemaVersion, rounds) {
  if (schemaVersion === C.LEGACY_BACKUP_VERSION) {
    if (typeof u.salt !== 'string' || !SHA256_HEX_RE.test(u.passwordHash || '')) throw badRequest(MSG.importInvalid);
    return { passwordHash: await bcrypt.hash(u.passwordHash, rounds), legacySalt: u.salt };
  }
  if (!BCRYPT_RE.test(u.passwordHash || '')) throw badRequest(MSG.importInvalid);
  return { passwordHash: u.passwordHash, legacySalt: u.legacySalt || null };
}

export function createBackupService({ repos, clock, config, entries }) {
  function exportData(actor) {
    assertAdmin(actor);
    return {
      schemaVersion: C.BACKUP_VERSION,
      exportedAt: clock.now().toISOString(),
      users: repos.users.list(),
      entries: repos.entries.listAll(),
      holidays: repos.holidays.list(),
    };
  }

  /** Grava um registro do backup; um erro de validação ganha a data para o usuário achar a linha. */
  function writeImportedEntry(userId, e, actor) {
    // Sem isto, um formato inesperado viraria "sem retornos" e apagaria os do dia.
    if (e.returns !== undefined && !Array.isArray(e.returns)) throw badRequest(MSG.importInvalid);
    try {
      entries.write({
        userId,
        date: e.date,
        content: snapshot(entryFromBody(e)),
        actor,
        source: C.AUDIT_SOURCES.IMPORT,
      });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      const where = typeof e.date === 'string' ? formatDateBR(e.date) : '?';
      throw badRequest(err.errors.map((msg) => `${where}: ${msg}`));
    }
  }

  /** @param actor administrador que importa pela tela, ou null quando vem da linha de comando */
  async function importData(actor, data) {
    if (actor) assertAdmin(actor);
    assertShape(data);

    // Hash (lento) antes da transação; só para usuários que ainda não existem.
    const incoming = await Promise.all(
      data.users.map(async (u) => {
        if (!u || typeof u !== 'object' || typeof u.id !== 'string') throw badRequest(MSG.importInvalid);
        const profile = profileFrom(u);
        const existing = profile.email ? repos.users.findByEmail(profile.email) : null;
        if (existing) return { backupId: u.id, existing };
        return { backupId: u.id, profile, password: await passwordFrom(u, data.schemaVersion, config.bcryptRounds) };
      }),
    );

    return repos.tx(() => {
      const idMap = new Map();
      const stamp = clock.now().toISOString();
      const summary = { usersCreated: 0, usersKept: 0, entries: 0, holidays: 0 };

      incoming.forEach((item) => {
        if (item.existing) {
          idMap.set(item.backupId, item.existing.id);
          summary.usersKept += 1;
          return;
        }
        const errors = validateUser(item.profile, repos.users.list());
        // A regra do último administrador vale para o banco final, verificada abaixo.
        assertValid(
          errors.filter((e) => e !== MSG.lastAdmin).map((e) => `${item.profile.email || item.backupId}: ${e}`),
        );
        const user = {
          ...item.profile,
          ...item.password,
          id: crypto.randomUUID(),
          createdAt: stamp,
          updatedAt: stamp,
        };
        repos.users.insert(user);
        idMap.set(item.backupId, user.id);
        summary.usersCreated += 1;
      });
      if (!repos.users.list().some(isAdmin)) throw badRequest(MSG.lastAdmin);

      data.entries.forEach((e) => {
        const userId = e && idMap.get(e.userId);
        if (!userId) throw badRequest(MSG.importInvalid);
        writeImportedEntry(userId, e, actor);
        summary.entries += 1;
      });

      (data.holidays || []).forEach((h) => {
        if (!h || typeof h !== 'object' || repos.holidays.list().some((x) => x.date === h.date)) return;
        assertValid(validateHoliday(h, []));
        repos.holidays.insert({
          id: crypto.randomUUID(),
          date: h.date,
          name: h.name,
          scope: h.scope,
          createdAt: stamp,
        });
        summary.holidays += 1;
      });
      return summary;
    });
  }

  return Object.freeze({ exportData, importData });
}
