import { expect, it } from 'vitest';
import { ecrireTerme } from './ecrire';

it('écrit un terme comme dans le cahier des charges', () => {
  expect(ecrireTerme({ type: 'sr', probabilite: 1.4, gravite: 6, facteurVitesse: 1, score: 8.4 })).toBe('1,4 × 6 × 1 = 8,4');
  expect(ecrireTerme({ type: 'pl', probabilite: 2, gravite: 6, facteurVitesse: null, score: 12 })).toBe('2 × 6 = 12');
});
