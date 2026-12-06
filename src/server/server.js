/* Ponto de entrada: lê a configuração, abre o banco, aplica migrations e sobe o servidor HTTP. */
import { loadConfig } from './config.js';
import { migrate, openDatabase } from './db/database.js';
import { createLogger } from './logger.js';

const config = loadConfig();
// O fuso define "hoje" e o horário das batidas; precisa valer antes de qualquer cálculo de data.
process.env.TZ = config.timeZone;
const logger = createLogger(config.logLevel);

const { createApp } = await import('./app.js');
const db = openDatabase(config.dbPath);
const applied = migrate(db);
if (applied.length) logger.info(`Migrations aplicadas: ${applied.join(', ')}`);

const { app } = createApp({ db, config, logger });
const server = app.listen(config.port, config.host, () => {
  const { port } = server.address();
  logger.info(
    `Banco de Horas em http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${port} (fuso ${config.timeZone})`,
  );
});

function shutdown(signal) {
  logger.info(`${signal} recebido, encerrando...`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
