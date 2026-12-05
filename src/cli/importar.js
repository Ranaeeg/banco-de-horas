/*
 * Importa um backup .json (da versão só-navegador ou desta versão) para o banco configurado em DB_PATH.
 * Uso: npm run importar -- caminho/do/backup.json
 */
import fs from 'node:fs';
import { MSG } from '../../shared/constants.js';
import { systemClock } from '../server/clock.js';
import { loadConfig } from '../server/config.js';
import { migrate, openDatabase } from '../server/db/database.js';
import { AppError } from '../server/errors.js';
import { createLogger } from '../server/logger.js';
import { createRepositories } from '../server/repositories/index.js';
import { createServices } from '../server/services/index.js';

const USAGE = 'Uso: npm run importar -- caminho/do/backup.json';

const config = loadConfig();
process.env.TZ = config.timeZone;
const logger = createLogger(config.logLevel === 'silent' ? 'silent' : 'info');

function readBackup(file) {
  if (!file) throw new AppError(400, USAGE);
  if (!fs.existsSync(file)) throw new AppError(400, `Arquivo não encontrado: ${file}`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new AppError(400, `${MSG.importInvalid} (${err.message})`);
  }
}

async function main(file) {
  const data = readBackup(file);
  const db = openDatabase(config.dbPath);
  try {
    migrate(db);
    const services = createServices({ repos: createRepositories(db), clock: systemClock, config });
    const summary = await services.backup.importData(null, data);
    logger.info(`Banco: ${config.dbPath}`);
    logger.info(MSG.backupImported(summary));
    logger.info('Os usuários importados entram com a mesma senha de antes (o hash antigo foi convertido para bcrypt).');
  } finally {
    db.close();
  }
}

try {
  await main(process.argv[2]);
} catch (err) {
  if (!(err instanceof AppError)) throw err;
  logger.error(err.errors.join('\n'));
  process.exitCode = 1;
}
