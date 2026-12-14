/* Ponto de entrada: lê a configuração, abre o banco, aplica migrations e sobe o servidor HTTP. */
import { loadConfig } from './config.js';
import { autoBackup } from './db/backup.js';
import { migrate, openDatabase } from './db/database.js';
import { createLogger } from './logger.js';

const config = loadConfig(process.env, { idleShutdown: process.argv.includes('--encerrar-ocioso') });
// O fuso define "hoje" e o horário das batidas; precisa valer antes de qualquer cálculo de data.
process.env.TZ = config.timeZone;
const logger = createLogger(config.logLevel);

const { createApp } = await import('./app.js');
// Antes das migrations: a cópia do dia preserva o banco como estava.
const backupStatus = autoBackup({ dbPath: config.dbPath, dir: config.backupDir, keep: config.backupKeep });
if (backupStatus && !backupStatus.ok) logger.error(`Backup automático falhou: ${backupStatus.error}`);

const db = openDatabase(config.dbPath);
const applied = migrate(db);
if (applied.length) logger.info(`Migrations aplicadas: ${applied.join(', ')}`);

const { app } = createApp({ db, config, logger, backupStatus });
const server = app.listen(config.port, config.host, () => {
  armIdleTimer();
  const { port } = server.address();
  logger.info(
    `Banco de Horas em http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${port} (fuso ${config.timeZone})`,
  );
});

let idleTimer;
let activeRequests = 0;
let shuttingDown = false;

function armIdleTimer() {
  if (shuttingDown || !config.idleShutdownMs || activeRequests) return;
  idleTimer = setTimeout(() => shutdown('Ociosidade'), config.idleShutdownMs);
}

if (config.idleShutdownMs) {
  // Registra a atividade antes do Express, inclusive para arquivos estáticos e respostas de erro.
  server.prependListener('request', (_req, res) => {
    clearTimeout(idleTimer);
    activeRequests += 1;
    res.once('close', () => {
      activeRequests -= 1;
      armIdleTimer();
    });
  });
}

function shutdown(reason) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearTimeout(idleTimer);
  logger.info(`${reason}: encerrando o servidor...`);
  server.close(() => db.close());
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
