/* Monta os serviços (casos de uso) sobre os repositórios. */
import { createAdjustmentService } from './adjustments.js';
import { createAuthService } from './auth.js';
import { createBackupService } from './backup.js';
import { createDashboardService } from './dashboard.js';
import { createEntryService } from './entries.js';
import { createHolidayService } from './holidays.js';
import { createLedger } from './ledger.js';
import { createReportService } from './reports.js';
import { createUserService } from './users.js';

export function createServices({ repos, clock, config, backupStatus }) {
  const ledger = createLedger({ repos });
  const auth = createAuthService({ repos, clock, config });
  const entries = createEntryService({ repos, clock, ledger });
  return Object.freeze({
    auth,
    entries,
    users: createUserService({ repos, clock, auth, ledger }),
    dashboard: createDashboardService({ repos, clock, ledger, backupStatus }),
    reports: createReportService({ repos, clock, ledger }),
    holidays: createHolidayService({ repos, clock }),
    adjustments: createAdjustmentService({ repos, clock, entries }),
    backup: createBackupService({ repos, clock, config, entries }),
  });
}
