import { describe, expect, it } from 'vitest';
import { comparerTemps, resumerDurees } from './temps';

describe('temps gagné (US-212)', () => {
  it('calcule la moyenne et la médiane sans les pauses ni les zéros', () => {
    expect(resumerDurees([10, 20, 60, 301, 0])).toEqual({ nombre: 3, moyenneS: 30, medianeS: 20 });
    expect(resumerDurees([10, 20]).medianeS).toBe(15);
  });

  it('multiplie le gain moyen par le nombre de segments mesurés', () => {
    // 90 s à la main contre 30 s avec l'IA, sur 60 segments : 1 heure.
    expect(comparerTemps(Array(60).fill(30), [90]).heuresGagnees).toBe(1);
  });

  it('ne conclut rien s’il manque une mesure', () => {
    expect(comparerTemps([30], []).heuresGagnees).toBeNull();
  });
});
