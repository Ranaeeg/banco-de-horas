/*
 * Camada de dados: única parte do sistema que conhece o localStorage.
 * Para trocar por uma API/banco de dados, basta reimplementar esta interface (ver docs/adr/0001).
 */
(function (BH) {
  'use strict';

  const { C, MSG } = BH;

  const emptyDb = () => ({ schemaVersion: C.SCHEMA_VERSION, users: [], entries: [] });

  const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

  function isDbShape(db) {
    return Boolean(db) && db.schemaVersion === C.SCHEMA_VERSION
      && Array.isArray(db.users) && Array.isArray(db.entries);
  }

  function load() {
    const raw = localStorage.getItem(C.STORAGE_KEY);
    if (!raw) return emptyDb();
    const db = JSON.parse(raw);
    if (!isDbShape(db)) throw new Error(MSG.storageCorrupt);
    return db;
  }

  function persist(db) {
    try {
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify(db));
    } catch (err) {
      if (err && err.name === 'QuotaExceededError') throw new Error(MSG.storageFull);
      throw err;
    }
  }

  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const stamp = (record) => ({ ...record, id: record.id || newId(), updatedAt: new Date().toISOString() });

  function upsert(list, record) {
    const exists = list.some((r) => r.id === record.id);
    return exists ? list.map((r) => (r.id === record.id ? record : r)) : [...list, record];
  }

  // ---- Usuários ----
  const getUsers = () => load().users;
  const getUser = (id) => getUsers().find((u) => u.id === id) || null;
  const findUserByEmail = (email) => {
    const wanted = (email || '').trim().toLowerCase();
    return getUsers().find((u) => u.email === wanted) || null;
  };

  function saveUser(user) {
    const db = load();
    const record = stamp({ ...user, email: user.email.trim().toLowerCase(), name: user.name.trim() });
    persist({ ...db, users: upsert(db.users, record) });
    return record;
  }

  function deleteUser(id) {
    const db = load();
    persist({
      ...db,
      users: db.users.filter((u) => u.id !== id),
      entries: db.entries.filter((e) => e.userId !== id),
    });
  }

  // ---- Registros de ponto ----
  const getEntries = (userId) => load().entries.filter((e) => e.userId === userId).sort(byDate);
  const getEntry = (userId, date) => load().entries.find((e) => e.userId === userId && e.date === date) || null;

  /** Garante um único registro por usuário/dia: um registro novo numa data existente a substitui. */
  function saveEntry(entry) {
    const db = load();
    const sameDay = db.entries.find((e) => e.userId === entry.userId && e.date === entry.date);
    const record = stamp({ ...entry, id: entry.id || (sameDay && sameDay.id) });
    const others = db.entries.filter((e) => !(e.userId === record.userId && e.date === record.date && e.id !== record.id));
    persist({ ...db, entries: upsert(others, record) });
    return record;
  }

  function deleteEntry(id) {
    const db = load();
    persist({ ...db, entries: db.entries.filter((e) => e.id !== id) });
  }

  // ---- Backup ----
  const exportJSON = () => JSON.stringify(load(), null, 2);

  function importJSON(text) {
    let db;
    try {
      db = JSON.parse(text);
    } catch (err) {
      throw new Error(MSG.importInvalid, { cause: err });
    }
    if (!isDbShape(db) || !db.users.length) throw new Error(MSG.importInvalid);
    persist(db);
  }

  BH.store = Object.freeze({
    getUsers, getUser, findUserByEmail, saveUser, deleteUser,
    getEntries, getEntry, saveEntry, deleteEntry, exportJSON, importJSON,
  });
})(window.BH = window.BH || {});
