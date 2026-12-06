import { defineConfig, devices } from '@playwright/test';

// E2E_PORT permite rodar várias execuções em paralelo, cada uma com seu banco.
const PORT = Number(process.env.E2E_PORT || 3100);

export default defineConfig({
  testDir: 'e2e',
  // Os cenários compartilham o mesmo banco (o primeiro cria o administrador): rodam em ordem.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] }, dependencies: ['desktop'] },
  ],
  webServer: {
    command: 'node e2e/server.js',
    url: `http://127.0.0.1:${PORT}/api/setup`,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      HOST: '127.0.0.1',
      DB_PATH: `data/e2e/banco-e2e-${PORT}.db`,
      TZ: 'America/Sao_Paulo',
      BCRYPT_ROUNDS: '4',
      LOGIN_MAX_ATTEMPTS: '50',
      LOG_LEVEL: 'warn',
      NODE_ENV: 'test',
    },
  },
});
