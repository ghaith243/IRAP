import type { Terme } from '@irap/shared';

const n = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');

/** « 1,4 × 6 × 1 = 8,4 » ; sans facteur de vitesse pour les piétons et les cyclistes. */
export const ecrireTerme = (t: Terme) =>
  `${[t.probabilite, t.gravite, ...(t.facteurVitesse === null ? [] : [t.facteurVitesse])].map(n).join(' × ')} = ${n(t.score)}`;
