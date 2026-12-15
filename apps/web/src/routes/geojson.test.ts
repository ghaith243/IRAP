import { describe, expect, it } from 'vitest';
import { lireGeoJson } from './geojson';

const ligne = { type: 'LineString', coordinates: [[10.5, 33.3], [10.6, 33.4]] };

describe('lireGeoJson', () => {
  it('lit une LineString, une Feature et une FeatureCollection d’une seule ligne', () => {
    for (const g of [ligne, { type: 'Feature', geometry: ligne }, { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: ligne }] }]) {
      expect(lireGeoJson(JSON.stringify(g))).toEqual({ ligne });
    }
  });

  it('explique pourquoi un fichier est refusé', () => {
    expect(lireGeoJson('pas du json')).toEqual({ erreur: expect.stringMatching(/JSON valide/) });
    expect(lireGeoJson(JSON.stringify({ type: 'Point', coordinates: [1, 2] }))).toEqual({ erreur: expect.stringMatching(/non prise en charge/) });
    expect(lireGeoJson(JSON.stringify({ type: 'FeatureCollection', features: [] }))).toEqual({ erreur: expect.stringMatching(/exactement une ligne/) });
    expect(lireGeoJson(JSON.stringify({ type: 'LineString', coordinates: [[10, 33], [10, 99]] }))).toEqual({ erreur: expect.stringMatching(/hors limites/) });
  });
});
