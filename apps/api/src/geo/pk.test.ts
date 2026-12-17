import type { LigneGeoJSON } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { longueurTraceKm } from '@irap/shared';
import { decouper, longueurKm, numeroSegment, pkDepuisPosition, positionDepuisPk, trancher } from './pk';

// Ligne droite plein nord le long du méridien 10,5° E : 0,25° de latitude ≈ 27,8 km.
const trace: LigneGeoJSON = {
  type: 'LineString',
  coordinates: [
    [10.5, 33.0],
    [10.5, 33.25],
  ],
};
const TOTAL = longueurKm(trace);
/** Route dont les PK correspondent exactement à la longueur du tracé. */
const depuis = (pkDebut: number) => ({ pkDebut, pkFin: pkDebut + TOTAL });
const KM_PAR_DEGRE = 111.195; // longueur d'un degré de latitude (sphère de Turf)

describe('pkDepuisPosition', () => {
  it('donne le PK d’un point posé sur le tracé', () => {
    const { pk, distanceAuTraceM } = pkDepuisPosition(trace, depuis(0), 10.5, 33.1);
    expect(pk).toBeCloseTo(0.1 * KM_PAR_DEGRE, 1);
    expect(distanceAuTraceM).toBeLessThan(1);
  });

  it('ajoute le PK de début de la route', () => {
    const { pk } = pkDepuisPosition(trace, depuis(12), 10.5, 33.1);
    expect(pk).toBeCloseTo(12 + 0.1 * KM_PAR_DEGRE, 1);
  });

  it('mesure l’écart d’un point situé à 50 m du tracé', () => {
    // 50 m vers l'est à la latitude 33,1° : 0,05 / (111,195 × cos 33,1°) degrés de longitude
    const dLon = 0.05 / (KM_PAR_DEGRE * Math.cos((33.1 * Math.PI) / 180));
    const { pk, distanceAuTraceM } = pkDepuisPosition(trace, depuis(0), 10.5 + dLon, 33.1);
    expect(distanceAuTraceM).toBeGreaterThan(49);
    expect(distanceAuTraceM).toBeLessThan(51);
    expect(pk).toBeCloseTo(0.1 * KM_PAR_DEGRE, 1);
  });

  it('ramène au début du tracé un point situé avant', () => {
    const { pk, distanceAuTraceM } = pkDepuisPosition(trace, depuis(0), 10.5, 32.99);
    expect(pk).toBe(0);
    expect(distanceAuTraceM).toBeGreaterThan(1000);
  });

  it('ramène à la fin du tracé un point situé après', () => {
    const { pk } = pkDepuisPosition(trace, depuis(0), 10.5, 33.3);
    expect(pk).toBeCloseTo(longueurKm(trace), 2);
  });
});

describe('positionDepuisPk', () => {
  it('fait l’aller-retour avec pkDepuisPosition', () => {
    const [lon, lat] = positionDepuisPk(trace, depuis(5), 15.25);
    const { pk } = pkDepuisPosition(trace, depuis(5), lon, lat);
    expect(pk).toBeCloseTo(15.25, 2);
  });
});

describe('decouper', () => {
  it('découpe 25 km en 250 segments de 100 m', () => {
    const segments = decouper(trace, 0, 25, 0.1);
    expect(segments).toHaveLength(250);
    expect(segments[0]).toMatchObject({ numero: 0, pkDebut: 0, pkFin: 0.1 });
    expect(segments.at(-1)).toMatchObject({ numero: 249, pkDebut: 24.9, pkFin: 25 });
    expect(longueurKm(segments[10]!.geometrie)).toBeCloseTo(TOTAL / 250, 3);
  });

  it('garde la vraie longueur du dernier morceau', () => {
    const segments = decouper(trancher(trace, depuis(0), 0, 0.25)!, 0, 0.25, 0.1);
    expect(segments).toHaveLength(3);
    expect(segments[2]).toMatchObject({ pkDebut: 0.2, pkFin: 0.25 });
    expect(longueurKm(segments[2]!.geometrie)).toBeCloseTo(0.05, 3);
  });

  it('va jusqu’au PK de fin et au bout du tracé, même si les longueurs diffèrent', () => {
    const route = { pkDebut: 452.1, pkFin: 479.5 }; // 27,4 km de PK pour 27,8 km de tracé
    const segments = decouper(trace, route.pkDebut, route.pkFin, 0.1);
    expect(segments).toHaveLength(274);
    expect(segments.at(-1)!.pkFin).toBe(479.5);
    expect(segments.at(-1)!.geometrie.coordinates.at(-1)![1]).toBeCloseTo(33.25, 6);
    // Le bout du tracé a le PK de fin, et tombe dans le dernier segment.
    expect(pkDepuisPosition(trace, route, 10.5, 33.25).pk).toBe(479.5);
    expect(pkDepuisPosition(trace, route, 10.5, 33.2499).pk).toBeGreaterThan(segments.at(-1)!.pkDebut);
    // Le milieu du tracé tombe au milieu des PK.
    expect(pkDepuisPosition(trace, route, 10.5, 33.125).pk).toBeCloseTo(465.8, 2);
  });

  it('refuse un pas nul ou des PK inversés', () => {
    expect(() => decouper(trace, 0, 25, 0)).toThrow();
    expect(() => decouper(trace, 10, 5, 0.1)).toThrow();
  });
});

describe('numeroSegment', () => {
  it('rattache un PK à son segment de 100 m', () => {
    expect(numeroSegment(12.35, { pkDebut: 0, pkFin: 25 }, 0.1)).toBe(123);
    expect(numeroSegment(12.3, { pkDebut: 0, pkFin: 25 }, 0.1)).toBe(123);
    expect(numeroSegment(0, { pkDebut: 0, pkFin: 25 }, 0.1)).toBe(0);
    expect(numeroSegment(12.35, { pkDebut: 12, pkFin: 25 }, 0.1)).toBe(3);
    // Le bout de la route est dans le dernier segment, pas dans un segment qui n’existe pas.
    expect(numeroSegment(476.7, { pkDebut: 452.1, pkFin: 476.7 }, 0.1)).toBe(245);
  });
});

describe('trancher', () => {
  it('découpe le tracé entre deux PK, à partir du PK de début de la route', () => {
    const morceau = trancher(trace, depuis(100), 102, 105)!;
    expect(longueurKm(morceau)).toBeCloseTo(3, 3);
    expect(pkDepuisPosition(trace, depuis(100), morceau.coordinates[0]![0]!, morceau.coordinates[0]![1]!).pk).toBeCloseTo(102, 2);
    expect(pkDepuisPosition(trace, depuis(100), morceau.coordinates.at(-1)![0]!, morceau.coordinates.at(-1)![1]!).pk).toBeCloseTo(105, 2);
  });

  it('s’arrête au bout du tracé quand les PK le dépassent, et rend null s’il ne l’atteint pas', () => {
    const total = longueurKm(trace);
    expect(longueurKm(trancher(trace, depuis(0), total - 1, total + 5)!)).toBeCloseTo(1, 3);
    expect(trancher(trace, depuis(0), total + 1, total + 5)).toBeNull();
    expect(trancher(trace, depuis(10), 10, 10)).toBeNull();
  });
});

describe('longueurTraceKm (partagée avec l’écran) = longueurKm de Turf', () => {
  it('donne la même longueur, au mètre près, sur un tracé sinueux', () => {
    const sinueux: LigneGeoJSON = {
      type: 'LineString',
      coordinates: Array.from({ length: 200 }, (_, i) => [10.5 + 0.0007 * i + 0.003 * Math.sin(i / 7), 33.3 + 0.0009 * i] as [number, number]),
    };
    expect(Math.abs(longueurTraceKm(sinueux.coordinates) - longueurKm(sinueux))).toBeLessThan(0.001);
  });
});
