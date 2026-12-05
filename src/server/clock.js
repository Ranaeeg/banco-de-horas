/* Relógio do servidor: a única fonte de "agora" (batidas de ponto e o dia de hoje). Testes injetam outro. */
export const systemClock = Object.freeze({ now: () => new Date() });

/** Relógio fixo/ajustável para testes. */
export function fixedClock(initial) {
  let current = new Date(initial);
  return Object.freeze({
    now: () => new Date(current),
    set: (value) => {
      current = new Date(value);
    },
  });
}
