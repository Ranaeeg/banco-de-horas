import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';

const MINUTES = '0.02';
const ENTRY_POINT = 'src/server/server.js';

async function launch(t, { enabled = true, minutes = MINUTES, nodeEnv = 'test' } = {}) {
  const args = enabled ? [ENTRY_POINT, '--encerrar-ocioso'] : [ENTRY_POINT];
  const child = spawn(process.execPath, args, {
    env: {
      ...process.env,
      NODE_ENV: nodeEnv,
      DB_PATH: ':memory:',
      HOST: '127.0.0.1',
      PORT: '0',
      IDLE_SHUTDOWN_MINUTES: minutes,
      LOG_LEVEL: 'info',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  const output = createInterface({ input: child.stdout });
  const exited = once(child, 'exit');
  for await (const line of output) {
    const match = line.match(/Banco de Horas em http:\/\/127\.0\.0\.1:(\d+)/);
    if (match) return { child, exited, base: `http://127.0.0.1:${match[1]}` };
  }
  assert.fail('O servidor não chegou a escutar.');
}

test(
  'presença anônima e outras requisições renovam o prazo antes do encerramento limpo',
  { timeout: 8000 },
  async (t) => {
    const { base, exited } = await launch(t);
    for (const [path, method, status] of [
      ['/api/presenca', 'POST', 204],
      ['/api/setup', 'GET', 200],
      ['/api/presenca', 'POST', 204],
    ]) {
      await delay(600);
      const response = await fetch(base + path, { method });
      assert.equal(response.status, status);
      await response.arrayBuffer();
    }
    assert.deepEqual(await exited, [0, null]);
    await assert.rejects(fetch(base + '/api/setup'));
  },
);

test('o prazo configurado só vale com a flag do lançador e aceita zero', { timeout: 8000 }, async (t) => {
  const servers = await Promise.all([
    launch(t, { enabled: false }),
    launch(t, { minutes: '0', nodeEnv: 'development' }),
    launch(t, { minutes: '' }),
  ]);
  await delay(1500);
  await Promise.all(
    servers.map(async ({ base }) => {
      const response = await fetch(base + '/api/setup');
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    }),
  );
});
