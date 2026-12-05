/* Regras de permissão por perfil. O colaborador só acessa os próprios dados; o administrador acessa todos. */
import { C } from '../../../shared/constants.js';
import { forbidden } from '../errors.js';

export const isAdmin = (user) => user.access === C.ACCESS.ADMIN;

export function assertAdmin(actor) {
  if (!isAdmin(actor)) throw forbidden();
}

export function assertCanAccessUser(actor, userId) {
  if (!isAdmin(actor) && actor.id !== userId) throw forbidden();
}

/** Dados do usuário que podem sair do servidor (nunca hash de senha nem sal). */
export function publicUser(user) {
  const { passwordHash: _hash, legacySalt: _salt, ...rest } = user;
  return rest;
}
