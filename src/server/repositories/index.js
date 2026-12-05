/* Camada de dados: a única que conhece o banco. Os serviços recebem este objeto. */
import { transaction } from '../db/database.js';
import { createAdjustmentRepository } from './adjustments.js';
import { createAuditRepository } from './audit.js';
import { createEntryRepository } from './entries.js';
import { createHolidayRepository } from './holidays.js';
import { createSessionRepository } from './sessions.js';
import { createUserRepository } from './users.js';

export function createRepositories(db) {
  return Object.freeze({
    users: createUserRepository(db),
    entries: createEntryRepository(db),
    sessions: createSessionRepository(db),
    holidays: createHolidayRepository(db),
    audit: createAuditRepository(db),
    adjustments: createAdjustmentRepository(db),
    tx: (fn) => transaction(db, fn),
  });
}
