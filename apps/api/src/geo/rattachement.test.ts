import type { LigneGeoJSON } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { vitessesParSegment } from '../campagnes/segments';
import { moyenneKmh, nombreSegments, rattacher, segmentsDeCampagne, vitesseTrajet } from './rattachement';

/** Route de 10 km vers le nord, PK 100 à 110. */
const KM_PAR_DEGRE = 111.195;
const trace: LigneGeoJSON = { type: 'LineString', coordinates: [[10.5, 33], [10.5, 33 + 10 / KM_PAR_DEGRE]] };
const route = { pkDebut: 100, pkFin: 110, trace };
const toute = { pkDebut: 100, pkFin: 110 };
const partie = { pkDebut: 103, pkFin: 105 };
/** Position au PK donné, décalée de `estM` mètres vers l'est. */
const a = (pk: number, estM = 0): [number, number] => [10.5 + estM / (111_195 * Math.cos((33 * Math.PI) / 180)), 33 + (pk - 100) / KM_PAR_DEGRE];

describe('segmentsDeCampagne', () => {
  it('découpe toute la route, ou seulement la partie de la campagne', () => {
    expect(segmentsDeCampagne(route, toute)).toHaveLength(100);
    const s = segmentsDeCampagne(route, partie);
    expect(s).toHaveLength(20);
    expect(s[0]).toMatchObject({ numero: 0, pkDebut: 103, pkFin: 103.1 });
    expect(s[0]!.geometrie.coordinates[0]![1]).toBeCloseTo(a(103)[1], 5);
    expect(s.at(-1)).toMatchObject({ numero: 19, pkFin: 105 });
    expect(s.at(-1)!.geometrie.coordinates.at(-1)![1]).toBeCloseTo(a(105)[1], 5);
  });

  it('nombreSegments annonce le même nombre, dernier segment incomplet compris', () => {
    for (const e of [toute, partie, { pkDebut: 100, pkFin: 100.25 }, { pkDebut: 101.3, pkFin: 107.65 }]) {
      expect(nombreSegments(e)).toBe(segmentsDeCampagne(route, e).length);
    }
  });
});

describe('rattacher', () => {
  it('donne le PK et le segment de la photo', () => {
    expect(rattacher(route, toute, a(104.05), 30)).toEqual({ horsItineraire: false, pk: 104.05, numero: 40 });
    expect(rattacher(route, partie, a(104.05, 12), 30)).toEqual({ horsItineraire: false, pk: 104.05, numero: 10 });
  });

  it('chaque photo tombe entre les PK de son segment', () => {
    const segments = segmentsDeCampagne(route, partie);
    for (let pk = 103; pk <= 105; pk += 0.013) {
      const r = rattacher(route, partie, a(pk), 30);
      const s = segments[r.numero!]!;
      expect(r.pk).toBeGreaterThanOrEqual(s.pkDebut);
      expect(r.pk).toBeLessThanOrEqual(s.pkFin);
    }
  });

  it('est hors itinéraire au-delà de la distance, sur le côté comme avant le début ou après la fin', () => {
    const hors = { horsItineraire: true, pk: null, numero: null };
    expect(rattacher(route, partie, a(104, 35), 30)).toEqual(hors);
    expect(rattacher(route, partie, a(104, 35), 50).horsItineraire).toBe(false);
    expect(rattacher(route, partie, a(102.9), 30)).toEqual(hors);
    expect(rattacher(route, partie, a(105.1), 30)).toEqual(hors);
    // Le GPS donne souvent quelques mètres d'avance ou de retard au départ : la photo reste dans le segment du bout.
    expect(rattacher(route, partie, a(102.98), 30)).toEqual({ horsItineraire: false, pk: 103, numero: 0 });
    expect(rattacher(route, partie, a(105.02), 30)).toEqual({ horsItineraire: false, pk: 105, numero: 19 });
  });
});

describe('vitesses', () => {
  const p = (secondes: number, pk: number | null, vitesseKmh: number | null) => ({ prisLe: new Date(secondes * 1000), pk, vitesseKmh });

  it('vitesse du trajet : moyenne des deux bouts, sinon distance ÷ temps, sinon vitesse de la photo', () => {
    expect(vitesseTrajet(p(10, 1.1, 60), p(0, 1, 40))).toBe(50);
    expect(vitesseTrajet(p(10, 1.1, null), p(0, 1, 40))).toBeCloseTo(36, 6);
    expect(vitesseTrajet(p(10, 1, null), p(0, 1.1, null))).toBeCloseTo(36, 6); // sens retour
    expect(vitesseTrajet(p(10, 1.1, 60), null)).toBe(60);
    expect(vitesseTrajet(p(10, 1.1, null), null)).toBeNull();
    expect(vitesseTrajet(p(10, null, null), p(0, 1, 40))).toBeNull();
  });

  it('ignore la photo précédente après une pause', () => {
    expect(vitesseTrajet(p(600, 1.1, 60), p(0, 1, 40))).toBe(60);
    expect(vitesseTrajet(p(600, 1.1, null), p(0, 1, 40))).toBeNull();
  });

  it('fait la moyenne par segment, sans les photos hors itinéraire ni les vitesses inconnues', () => {
    expect(moyenneKmh([50, null, 61])).toBe(55.5);
    expect(moyenneKmh([null])).toBeNull();
    const v = vitessesParSegment([
      { ...p(0, 1, 40), segment: 's1' },
      { ...p(5, 1.05, 50), segment: 's1' },
      { ...p(10, null, 90), segment: null },
      { ...p(15, 1.15, 70), segment: 's2' },
    ]);
    expect(Object.fromEntries(v)).toEqual({ s1: 42.5, s2: 80 });
  });
});
