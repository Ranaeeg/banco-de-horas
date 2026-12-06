/* Logger mínimo com níveis. Único ponto de saída de log do servidor. */
const LEVELS = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40, silent: 100 });

export function createLogger(level = 'info') {
  const threshold = LEVELS[level] ?? LEVELS.info;
  const write = (name, stream) => (message, details) => {
    if (LEVELS[name] < threshold) return;
    const line = `${new Date().toISOString()} ${name.toUpperCase()} ${message}`;
    stream(
      details === undefined ? line : `${line} ${details instanceof Error ? details.stack : JSON.stringify(details)}`,
    );
  };
  /* eslint-disable no-console -- este é o logger do projeto */
  return Object.freeze({
    debug: write('debug', console.log),
    info: write('info', console.log),
    warn: write('warn', console.warn),
    error: write('error', console.error),
  });
  /* eslint-enable no-console */
}
