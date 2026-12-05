/* Casos de uso de usuários: configuração inicial, cadastro, edição, exclusão e listagem com saldo. */
import crypto from 'node:crypto';
import { C, MSG } from '../../../shared/constants.js';
import * as time from '../../../shared/time.js';
import { validateUser } from '../../../shared/validation.js';
import { assertValid, badRequest, conflict, notFound } from '../errors.js';
import { assertAdmin, assertCanAccessUser, isAdmin, publicUser } from './policy.js';

// Campos que cada perfil pode alterar (lista branca contra atribuição em massa).
const STRING_FIELDS = ['name', 'email', 'jobTitle', 'department', 'startDate', 'access'];
const PROFILE_FIELDS = ['name', 'email', 'jobTitle', 'department'];
const ADMIN_FIELDS = [...PROFILE_FIELDS, 'dailyMinutes', 'startDate', 'initialBalanceMinutes', 'access', 'workdays'];

/** Copia do corpo da requisição só os campos permitidos; texto que não é string vira vazio (e falha na validação). */
function pickFields(body, allowed) {
  const source = body && typeof body === 'object' ? body : {};
  return Object.fromEntries(
    allowed
      .filter((key) => key in source)
      .map((key) => {
        const value = source[key];
        if (!STRING_FIELDS.includes(key)) return [key, value];
        return [key, typeof value === 'string' ? value.trim() : ''];
      }),
  );
}

const passwordFrom = (body) => (body && typeof body.password === 'string' ? body.password : '');

export function createUserService({ repos, clock, auth, ledger }) {
  const newUserDefaults = () => ({
    name: '',
    email: '',
    jobTitle: '',
    department: '',
    dailyMinutes: C.DEFAULT_DAILY_MINUTES,
    startDate: time.todayISO(clock.now()),
    initialBalanceMinutes: 0,
    access: C.ACCESS.USER,
    workdays: [...C.DEFAULT_WORKDAYS],
  });

  const normalize = (user) => ({ ...user, email: user.email.toLowerCase() });

  async function buildNewUser(fields, password) {
    const candidate = normalize({ ...newUserDefaults(), ...fields });
    assertValid(validateUser(candidate, repos.users.list(), { password, requirePassword: true }));
    const stamp = clock.now().toISOString();
    return {
      ...candidate,
      id: crypto.randomUUID(),
      passwordHash: await auth.hashPassword(password),
      legacySalt: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
  }

  const needsSetup = () => repos.users.count() === 0;

  /** Primeiro acesso: cria o administrador inicial. Só funciona com o banco vazio. */
  async function setup(body) {
    if (!needsSetup()) throw conflict(MSG.setupDone);
    const user = await buildNewUser({ ...pickFields(body, ADMIN_FIELDS), access: C.ACCESS.ADMIN }, passwordFrom(body));
    // Confere de novo dentro da transação: duas configurações simultâneas não criam dois administradores.
    return repos.tx(() => {
      if (!needsSetup()) throw conflict(MSG.setupDone);
      return publicUser(repos.users.insert(user));
    });
  }

  async function create(actor, body) {
    assertAdmin(actor);
    const user = await buildNewUser(pickFields(body, ADMIN_FIELDS), passwordFrom(body));
    return publicUser(repos.users.insert(user));
  }

  function findOrFail(id) {
    const user = repos.users.findById(id);
    if (!user) throw notFound(MSG.userNotFound);
    return user;
  }

  function get(actor, id) {
    assertCanAccessUser(actor, id);
    return publicUser(findOrFail(id));
  }

  /** @param sessionTokenHash sessão atual, preservada quando o próprio usuário troca a senha */
  async function update(actor, id, body, sessionTokenHash = '') {
    assertCanAccessUser(actor, id);
    const existing = findOrFail(id);
    const password = passwordFrom(body);
    const candidate = normalize({ ...existing, ...pickFields(body, isAdmin(actor) ? ADMIN_FIELDS : PROFILE_FIELDS) });
    assertValid(validateUser(candidate, repos.users.list(), { password }));
    const passwordFields = password ? { passwordHash: await auth.hashPassword(password), legacySalt: null } : {};
    const saved = repos.tx(() => {
      const record = repos.users.update({ ...candidate, ...passwordFields, updatedAt: clock.now().toISOString() });
      // Senha trocada: encerra as outras sessões desse usuário.
      if (password) repos.sessions.removeByUserExcept(id, sessionTokenHash);
      return record;
    });
    return publicUser(saved);
  }

  function remove(actor, id) {
    assertAdmin(actor);
    const target = findOrFail(id);
    if (target.id === actor.id) throw badRequest(MSG.cannotDeleteSelf);
    repos.tx(() => {
      const admins = repos.users.list().filter(isAdmin);
      if (isAdmin(target) && admins.length <= 1) throw badRequest(MSG.lastAdmin);
      repos.users.remove(id);
    });
  }

  /** Lista para administradores, com o saldo acumulado de cada um calculado no servidor. */
  function list(actor) {
    assertAdmin(actor);
    const today = time.todayISO(clock.now());
    const holidays = ledger.holidayMap();
    return repos.users.list().map((u) => ({
      ...publicUser(u),
      balance: ledger.accumulated(u, today, today, holidays),
    }));
  }

  return Object.freeze({ newUserDefaults, needsSetup, setup, create, get, update, remove, list });
}
