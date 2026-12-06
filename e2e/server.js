/* Sobe o servidor para os testes ponta a ponta com um banco novo e vazio a cada execução. */
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve(process.env.DB_PATH);
for (const suffix of ['', '-shm', '-wal']) fs.rmSync(dbPath + suffix, { force: true });
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

await import('../src/server/server.js');
