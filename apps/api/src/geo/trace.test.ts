import { describe, expect, it } from 'vitest';
import { ecartLongueur, extraireLigne, lireLatLon, urlOsrm, versFeature } from './trace';

describe('lireLatLon', () => {
  it('lit « latitude,longitude » et renvoie [longitude, latitude]', () => {
    expect(lireLatLon('33.3549, 10.5055')).toEqual([10.5055, 33.3549]);
  });

  it('refuse un texte illisible ou hors limites', () => {
    expect(() => lireLatLon('Médenine')).toThrow(/illisible/);
    expect(() => lireLatLon('133,10')).toThrow(/hors limites/);
  });
});

describe('urlOsrm', () => {
  it('construit l’URL avec départ, points de passage et arrivée', () => {
    const url = urlOsrm([
      [10.5, 33.35],
      [10.44, 33.43],
      [10.36, 33.52],
    ]);
    expect(url).toBe(
      'https://router.project-osrm.org/route/v1/driving/10.5,33.35;10.44,33.43;10.36,33.52?overview=full&geometries=geojson',
    );
  });
});

describe('extraireLigne', () => {
  const ligne = { type: 'LineString', coordinates: [[10.5, 33.3], [10.4, 33.4]] };

  it('accepte une géométrie, une Feature ou une FeatureCollection d’une ligne', () => {
    expect(extraireLigne(ligne).coordinates).toHaveLength(2);
    expect(extraireLigne({ type: 'Feature', geometry: ligne, properties: {} }).type).toBe('LineString');
    expect(
      extraireLigne({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: ligne }] }).coordinates,
    ).toEqual([[10.5, 33.3], [10.4, 33.4]]);
  });

  it('refuse plusieurs lignes ou un autre type de géométrie', () => {
    const deux = { type: 'FeatureCollection', features: [{ geometry: ligne }, { geometry: ligne }] };
    expect(() => extraireLigne(deux)).toThrow(/exactement une ligne/);
    expect(() => extraireLigne({ type: 'Point', coordinates: [10, 33] })).toThrow(/non prise en charge/);
  });
});

describe('ecartLongueur', () => {
  it('mesure l’écart relatif entre le tracé et les PK', () => {
    expect(ecartLongueur(25.5, 0, 25)).toBeCloseTo(0.02);
  });
});

describe('versFeature', () => {
  it('produit une Feature qui se réimporte avec extraireLigne', () => {
    const trace = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.4, 33.4]] as [number, number][] };
    const f = versFeature({ nom: 'RN1 test', classe: 'RN', pkDebut: 1, pkFin: 15, trace }, 14.0016);
    expect(f.properties).toEqual({ nom: 'RN1 test', classe: 'RN', pkDebut: 1, pkFin: 15, longueurKm: 14.002 });
    expect(extraireLigne(f)).toEqual(trace);
  });
});
