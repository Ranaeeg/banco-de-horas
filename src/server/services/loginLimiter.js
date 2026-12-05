/*
 * Limite de tentativas de login, em memória (uma instância do servidor; ver ADR 0002).
 * Conta falhas por IP + e-mail e, com folga maior, por IP (impede testar muitos e-mails do mesmo endereço).
 */
const IP_MULTIPLIER = 4;

export function createLoginLimiter({ maxAttempts, windowMs, clock }) {
  const failures = new Map();

  const keysFor = (ip, email) => [
    { key: `ip:${ip}|${email.trim().toLowerCase()}`, max: maxAttempts },
    { key: `ip:${ip}`, max: maxAttempts * IP_MULTIPLIER },
  ];

  const recent = (key, nowMs) => (failures.get(key) || []).filter((t) => nowMs - t < windowMs);

  /** Milissegundos até liberar (0 = pode tentar). */
  function retryAfterMs(ip, email) {
    const nowMs = clock.now().getTime();
    return keysFor(ip, email).reduce((wait, { key, max }) => {
      const list = recent(key, nowMs);
      if (list.length < max) return wait;
      return Math.max(wait, list[list.length - max] + windowMs - nowMs);
    }, 0);
  }

  function recordFailure(ip, email) {
    const nowMs = clock.now().getTime();
    keysFor(ip, email).forEach(({ key }) => failures.set(key, [...recent(key, nowMs), nowMs]));
  }

  function reset(ip, email) {
    failures.delete(keysFor(ip, email)[0].key);
  }

  return Object.freeze({ retryAfterMs, recordFailure, reset });
}
