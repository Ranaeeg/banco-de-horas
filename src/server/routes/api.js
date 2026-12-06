/* Rotas REST: validam a entrada HTTP e delegam aos serviços (que aplicam regras e permissões). */
import { Router } from 'express';
import { C } from '../../../shared/constants.js';
import { reportFilename, reportToCsv } from '../reports/csv.js';
import { reportToPdf } from '../reports/pdf.js';
import {
  SESSION_COOKIE,
  cookieOptions,
  notFoundApi,
  requireAdmin,
  requireAuth,
  sessionToken,
  sessionTokenHash,
} from '../http/middleware.js';

const attachment = (filename) => `attachment; filename="${filename}"`;

export function createApiRouter({ services, config, clock }) {
  const api = Router();
  const { auth, users, entries, dashboard, reports, holidays, adjustments, backup } = services;

  const startSession = (res, userId) => {
    const { token, expiresAt } = auth.createSession(userId);
    res.cookie(SESSION_COOKIE, token, cookieOptions(config, expiresAt));
  };

  // ---- Público ----
  api.get('/health', (_req, res) => res.json({ ok: true, serverTime: clock.now().toISOString() }));

  api.get('/setup', (_req, res) => res.json({ needsSetup: users.needsSetup() }));

  api.post('/setup', async (req, res) => {
    const user = await users.setup(req.body);
    startSession(res, user.id);
    res.status(201).json({ user });
  });

  api.post('/auth/login', async (req, res) => {
    const { user, session } = await auth.login(req.body?.email, req.body?.password, req.ip);
    res.cookie(SESSION_COOKIE, session.token, cookieOptions(config, session.expiresAt));
    res.json({ user });
  });

  api.post('/auth/logout', (req, res) => {
    auth.logout(sessionToken(req));
    res.clearCookie(SESSION_COOKIE, cookieOptions(config));
    res.status(204).end();
  });

  // ---- Autenticado ----
  api.use(requireAuth);

  api.get('/auth/me', (req, res) => res.json({ user: users.get(req.user, req.user.id) }));

  api.get('/dashboard', (req, res) => res.json(dashboard.summary(req.user)));

  api.post('/punch', (req, res) => res.status(201).json(entries.punch(req.user, req.body?.field)));

  // Usuários
  api.get('/users', requireAdmin, (req, res) => res.json({ users: users.list(req.user) }));
  api.post('/users', requireAdmin, async (req, res) =>
    res.status(201).json({ user: await users.create(req.user, req.body) }),
  );
  api.get('/users/:id', (req, res) => res.json({ user: users.get(req.user, req.params.id) }));
  api.put('/users/:id', async (req, res) =>
    res.json({ user: await users.update(req.user, req.params.id, req.body, sessionTokenHash(req)) }),
  );
  api.delete('/users/:id', requireAdmin, (req, res) => {
    users.remove(req.user, req.params.id);
    res.status(204).end();
  });

  // Registros de ponto
  api.get('/users/:id/entries', (req, res) => res.json(entries.listMonth(req.user, req.params.id, req.query.month)));
  api.get('/users/:id/entries/:date', (req, res) => res.json(entries.getDay(req.user, req.params.id, req.params.date)));
  api.put('/users/:id/entries/:date', requireAdmin, (req, res) =>
    res.json({ entry: entries.save(req.user, req.params.id, req.params.date, req.body) }),
  );
  api.delete('/users/:id/entries/:date', requireAdmin, (req, res) => {
    entries.remove(req.user, req.params.id, req.params.date);
    res.status(204).end();
  });
  api.put('/users/:id/entries/:date/activities', (req, res) =>
    res.json({ entry: entries.saveActivities(req.user, req.params.id, req.params.date, req.body) }),
  );
  api.get('/users/:id/entries/:date/history', (req, res) =>
    res.json({ history: entries.history(req.user, req.params.id, req.params.date) }),
  );

  // Relatórios (JSON, CSV e PDF a partir do mesmo cálculo)
  const reportQuery = (req) => ({ userId: req.query.userId, type: req.query.type, ref: req.query.ref });
  api.get('/reports', (req, res) => res.json(reports.build(req.user, reportQuery(req))));
  api.get('/reports/csv', (req, res) => {
    const rep = reports.build(req.user, reportQuery(req));
    res
      .type('text/csv; charset=utf-8')
      .set('Content-Disposition', attachment(reportFilename(rep, C.REPORT_FORMATS.CSV)));
    res.send(reportToCsv(rep));
  });
  api.get('/reports/pdf', async (req, res) => {
    const rep = reports.build(req.user, reportQuery(req));
    const pdf = await reportToPdf(rep);
    res.type('application/pdf').set('Content-Disposition', attachment(reportFilename(rep, C.REPORT_FORMATS.PDF)));
    res.send(pdf);
  });

  // Feriados
  api.get('/holidays', (_req, res) => res.json({ holidays: holidays.list() }));
  api.post('/holidays', requireAdmin, (req, res) =>
    res.status(201).json({ holiday: holidays.create(req.user, req.body) }),
  );
  api.delete('/holidays/:id', requireAdmin, (req, res) => {
    holidays.remove(req.user, req.params.id);
    res.status(204).end();
  });

  // Solicitações de ajuste
  api.get('/adjustments', (req, res) =>
    res.json({
      adjustments: adjustments.list(req.user, { status: req.query.status || null, userId: req.query.userId || null }),
    }),
  );
  api.post('/adjustments', (req, res) => res.status(201).json({ adjustment: adjustments.create(req.user, req.body) }));
  api.post('/adjustments/:id/approve', requireAdmin, (req, res) =>
    res.json({ adjustment: adjustments.approve(req.user, req.params.id, req.body) }),
  );
  api.post('/adjustments/:id/reject', requireAdmin, (req, res) =>
    res.json({ adjustment: adjustments.reject(req.user, req.params.id, req.body) }),
  );
  api.delete('/adjustments/:id', (req, res) => {
    adjustments.cancel(req.user, req.params.id);
    res.status(204).end();
  });

  // Backup
  api.get('/backup', requireAdmin, (req, res) => {
    const data = backup.exportData(req.user);
    const name = `banco-de-horas-backup-${data.exportedAt.slice(0, 10)}.json`;
    res.set('Content-Disposition', attachment(name)).json(data);
  });
  api.post('/backup/import', requireAdmin, async (req, res) =>
    res.json({ summary: await backup.importData(req.user, req.body) }),
  );

  api.use(notFoundApi);
  return api;
}
