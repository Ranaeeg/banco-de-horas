/* Autenticação local: senha guardada como SHA-256 com sal, sessão lembrada no navegador. */
(function (BH) {
  'use strict';

  const { C, MSG, store } = BH;
  const SALT_BYTES = 16;

  const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

  function requireCrypto() {
    if (!window.crypto || !window.crypto.subtle) throw new Error(MSG.cryptoUnavailable);
  }

  async function hashPassword(password, salt) {
    requireCrypto();
    const data = new TextEncoder().encode(`${salt}:${password}`);
    return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
  }

  function newSalt() {
    requireCrypto();
    return toHex(crypto.getRandomValues(new Uint8Array(SALT_BYTES)));
  }

  async function withPassword(user, password) {
    const salt = newSalt();
    return { ...user, salt, passwordHash: await hashPassword(password, salt) };
  }

  async function login(email, password) {
    const user = store.findUserByEmail(email);
    if (!user) return null;
    const hash = await hashPassword(password, user.salt);
    if (hash !== user.passwordHash) return null;
    localStorage.setItem(C.SESSION_KEY, user.id);
    return user;
  }

  const startSession = (user) => localStorage.setItem(C.SESSION_KEY, user.id);
  const logout = () => localStorage.removeItem(C.SESSION_KEY);

  function currentUser() {
    const id = localStorage.getItem(C.SESSION_KEY);
    return id ? store.getUser(id) : null;
  }

  const isAdmin = (user) => Boolean(user) && user.access === C.ACCESS.ADMIN;

  BH.auth = Object.freeze({ withPassword, login, startSession, logout, currentUser, isAdmin });
})(window.BH = window.BH || {});
