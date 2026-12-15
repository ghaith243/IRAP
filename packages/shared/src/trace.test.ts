import { describe, expect, it } from 'vitest';
import { ECART_LONGUEUR_MAX, distanceKm, ecartLongueur, erreurLigne, extraireLigne, longueurTraceKm } from './trace';

describe('extraireLigne', () => {
  const coordinates = [[10.5, 33.3], [10.6, 33.4]];
  it('accepte une LineString, une Feature et une FeatureCollection d’une seule ligne', () => {
    const ligne = { type: 'LineString', coordinates };
    expect(extraireLigne(ligne)).toEqual({ type: 'LineString', coordinates });
    expect(extraireLigne({ type: 'Feature', properties: {}, geometry: ligne })).toEqual(ligne);
    expect(extraireLigne({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: ligne }] })).toEqual(ligne);
  });

  it('refuse deux lignes, un point, ou rien', () => {
    const f = { type: 'Feature', geometry: { type: 'LineString', coordinates } };
    expect(() => extraireLigne({ type: 'FeatureCollection', features: [f, f] })).toThrow(/exactement une ligne/);
    expect(() => extraireLigne({ type: 'Point', coordinates: [1, 2] })).toThrow(/non prise en charge/);
    expect(() => extraireLigne(null)).toThrow();
  });

  it('retire l’altitude éventuelle', () => {
    expect(extraireLigne({ type: 'LineString', coordinates: [[1, 2, 30], [3, 4, 50]] }).coordinates).toEqual([[1, 2], [3, 4]]);
  });
});

describe('longueurTraceKm', () => {
  it('mesure un degré de latitude (~111,19 km)', () => {
    expect(distanceKm([10, 33], [10, 34])).toBeCloseTo(111.195, 2);
  });

  it('additionne les segments', () => {
    expect(longueurTraceKm([[10, 33], [10, 34], [10, 35]])).toBeCloseTo(222.39, 1);
    expect(longueurTraceKm([[10, 33]])).toBe(0);
  });
});

describe('ecartLongueur', () => {
  it('est relatif à l’étendue des PK', () => {
    expect(ecartLongueur(25.5, 0, 25)).toBeCloseTo(0.02);
    expect(ECART_LONGUEUR_MAX).toBe(0.02);
  });
});

describe('erreurLigne', () => {
  it('accepte une ligne correcte', () => {
    expect(erreurLigne({ type: 'LineString', coordinates: [[10, 33], [10.1, 33.1]] })).toBeNull();
  });
  it('refuse un point seul, un point illisible et des coordonnées hors limites', () => {
    expect(erreurLigne({ type: 'LineString', coordinates: [[10, 33]] })).toMatch(/au moins 2 points/);
    expect(erreurLigne({ type: 'LineString', coordinates: [[10, 33], [Number.NaN, 1]] })).toMatch(/illisible/);
    expect(erreurLigne({ type: 'LineString', coordinates: [[10, 33], [10, 91]] })).toMatch(/hors limites/);
    expect(erreurLigne({ type: 'LineString', coordinates: [[10, 33], [181, 1]] })).toMatch(/hors limites/);
  });
});
