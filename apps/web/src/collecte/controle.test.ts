import { describe, expect, it } from 'vitest';
import { gpsPrecis, toutEstPret } from './controle';

const pret = { fixe: true, precisionM: 8, precisionMaxM: 20, branche: true };

describe('gpsPrecis', () => {
  it('vrai quand la précision est inférieure ou égale au maximum', () => {
    expect(gpsPrecis(8, 20)).toBe(true);
    expect(gpsPrecis(20, 20)).toBe(true);
  });

  it('faux au-delà, sans position, ou avec une valeur invalide', () => {
    expect(gpsPrecis(20.1, 20)).toBe(false);
    expect(gpsPrecis(null, 20)).toBe(false);
    expect(gpsPrecis(Number.NaN, 20)).toBe(false);
  });
});

describe('toutEstPret', () => {
  it('démarrer n’est actif que si les trois points sont cochés', () => {
    expect(toutEstPret(pret)).toBe(true);
    expect(toutEstPret({ ...pret, fixe: false })).toBe(false);
    expect(toutEstPret({ ...pret, branche: false })).toBe(false);
    expect(toutEstPret({ ...pret, precisionM: 35 })).toBe(false);
    expect(toutEstPret({ ...pret, precisionM: null })).toBe(false);
  });
});
