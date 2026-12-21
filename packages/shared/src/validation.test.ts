import { describe, expect, it } from 'vitest';
import { CODES_ATTRIBUTS } from './attributs';
import { completerAttributs, ordreIncertitude, origineDecision } from './validation';

describe('origineDecision', () => {
  it('se déduit de la proposition de l’IA', () => {
    expect(origineDecision('absente', 'absente')).toBe('validee');
    expect(origineDecision('absente', 'presente')).toBe('corrigee');
    expect(origineDecision(null, 'presente')).toBe('manuelle');
  });
});

describe('completerAttributs', () => {
  it('donne toujours les 8 attributs, dans l’ordre', () => {
    const a = completerAttributs([{ nom: 'voies', valeurIA: '1', confiance: 0.7, origine: 'ia' }]);
    expect(a.map((x) => x.nom)).toEqual(CODES_ATTRIBUTS);
    expect(a[7]).toEqual({ nom: 'voies', valeurIA: '1', confiance: 0.7, valeurFinale: null, origine: 'ia' });
    expect(a[0]).toEqual({ nom: 'glissiere', valeurIA: null, confiance: null, valeurFinale: null, origine: null });
  });
});

describe('ordreIncertitude (US-208)', () => {
  it('les segments où l’IA hésite le plus d’abord ; sans proposition, en tête ; à égalité, l’ordre du parcours', () => {
    const s = (numero: number, confianceMin: number | null) => ({ numero, confianceMin });
    expect(ordreIncertitude([s(0, 0.9), s(1, 0.4), s(2, null), s(3, 0.4), s(4, 0.7)]).map((x) => x.numero)).toEqual([2, 1, 3, 4, 0]);
  });
});
