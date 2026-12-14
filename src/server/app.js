/* Aplicação Express: segurança, API e arquivos estáticos da interface. Sem efeitos colaterais (testável). */
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { ROOT_DIR } from './config.js';
import { systemClock } from './clock.js';
import { errorHandler, loadUser, requireJson } from './http/middleware.js';
import { createRepositories } from './repositories/index.js';
import { createApiRouter } from './routes/api.js';
import { createServices } from './services/index.js';

const JSON_LIMIT = '100kb';
const BACKUP_JSON_LIMIT = '20mb';

export function createApp({ db, config, logger, clock = systemClock, backupStatus = null }) {
  const repos = createRepositories(db);
  const services = createServices({ repos, clock, config, backupStatus });
  const app = express();

  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          // Em HTTP local, upgrade-insecure-requests quebraria o acesso pelo IP da rede.
          upgradeInsecureRequests: config.cookieSecure ? [] : null,
        },
      },
      hsts: config.cookieSecure,
    }),
  );

  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // A presença aceita POST vazio (inclusive sendBeacon) e não consulta a sessão.
  app.post('/api/presenca', (_req, res) => res.status(204).end());
  app.use('/api', requireJson);
  app.use('/api/backup/import', express.json({ limit: BACKUP_JSON_LIMIT }));
  app.use('/api', express.json({ limit: JSON_LIMIT }));
  app.use('/api', loadUser(services.auth));
  app.use('/api', createApiRouter({ services, config, clock }));

  app.use('/shared', express.static(path.join(ROOT_DIR, 'shared')));
  app.use(express.static(path.join(ROOT_DIR, 'public')));

  app.use(errorHandler(logger));
  return { app, services, repos };
}
