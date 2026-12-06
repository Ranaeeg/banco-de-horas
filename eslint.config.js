import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'data/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-console': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-else-return': 'error',
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  // Servidor, linha de comando, testes e configurações rodam no Node.
  { files: ['src/**', 'test/**', 'e2e/**', 'scripts/**', '*.config.js'], languageOptions: { globals: globals.node } },
  // Interface roda no navegador.
  { files: ['public/**'], languageOptions: { globals: globals.browser } },
  // Domínio compartilhado: não pode depender de APIs específicas de Node nem do navegador.
  { files: ['shared/**'], languageOptions: { globals: {} } },
  prettier,
];
