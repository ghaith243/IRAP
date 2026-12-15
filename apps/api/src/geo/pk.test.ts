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
const KM_PAR_DEGRE = 111.195; // longueur d'un degré de latitude (sphère de Turf)

describe('pkDepuisPosition', () => {
  it('donne le PK d’un point posé sur le tracé', () => {
    const { pk, distanceAuTraceM } = pkDepuisPosition(trace, 0, 10.5, 33.1);
    expect(pk).toBeCloseTo(0.1 * KM_PAR_DEGRE, 1);
    expect(distanceAuTraceM).toBeLessThan(1);
  });

  it('ajoute le PK de début de la route', () => {
    const { pk } = pkDepuisPosition(trace, 12, 10.5, 33.1);
    expect(pk).toBeCloseTo(12 + 0.1 * KM_PAR_DEGRE, 1);
  });

  it('mesure l’écart d’un point situé à 50 m du tracé', () => {
    // 50 m vers l'est à la latitude 33,1° : 0,05 / (111,195 × cos 33,1°) degrés de longitude
    const dLon = 0.05 / (KM_PAR_DEGRE * Math.cos((33.1 * Math.PI) / 180));
    const { pk, distanceAuTraceM } = pkDepuisPosition(trace, 0, 10.5 + dLon, 33.1);
    expect(distanceAuTraceM).toBeGreaterThan(49);
    expect(distanceAuTraceM).toBeLessThan(51);
    expect(pk).toBeCloseTo(0.1 * KM_PAR_DEGRE, 1);
  });

  it('ramène au début du tracé un point situé avant', () => {
    const { pk, distanceAuTraceM } = pkDepuisPosition(trace, 0, 10.5, 32.99);
    expect(pk).toBe(0);
    expect(distanceAuTraceM).toBeGreaterThan(1000);
  });

  it('ramène à la fin du tracé un point situé après', () => {
    const { pk } = pkDepuisPosition(trace, 0, 10.5, 33.3);
    expect(pk).toBeCloseTo(longueurKm(trace), 2);
  });
});

describe('positionDepuisPk', () => {
  it('fait l’aller-retour avec pkDepuisPosition', () => {
    const [lon, lat] = positionDepuisPk(trace, 5, 15.25);
    const { pk } = pkDepuisPosition(trace, 5, lon, lat);
    expect(pk).toBeCloseTo(15.25, 2);
  });
});

describe('decouper', () => {
  it('découpe 25 km en 250 segments de 100 m', () => {
    const segments = decouper(trace, 0, 25, 0.1);
    expect(segments).toHaveLength(250);
    expect(segments[0]).toMatchObject({ numero: 0, pkDebut: 0, pkFin: 0.1 });
    expect(segments.at(-1)).toMatchObject({ numero: 249, pkDebut: 24.9, pkFin: 25 });
    expect(longueurKm(segments[10]!.geometrie)).toBeCloseTo(0.1, 3);
  });

  it('garde la vraie longueur du dernier morceau', () => {
    const segments = decouper(trace, 0, 0.25, 0.1);
    expect(segments).toHaveLength(3);
    expect(segments[2]).toMatchObject({ pkDebut: 0.2, pkFin: 0.25 });
    expect(longueurKm(segments[2]!.geometrie)).toBeCloseTo(0.05, 3);
  });

  it('s’arrête au bout du tracé s’il est plus court que les PK déclarés', () => {
    const sections = decouper(trace, 0, 40, 1);
    expect(sections).toHaveLength(28);
    expect(sections.at(-1)!.pkFin).toBeCloseTo(longueurKm(trace), 2);
  });

  it('refuse un pas nul ou des PK inversés', () => {
    expect(() => decouper(trace, 0, 25, 0)).toThrow();
    expect(() => decouper(trace, 10, 5, 0.1)).toThrow();
  });
});

describe('numeroSegment', () => {
  it('rattache un PK à son segment de 100 m', () => {
    expect(numeroSegment(12.35, 0, 0.1)).toBe(123);
    expect(numeroSegment(12.3, 0, 0.1)).toBe(123);
    expect(numeroSegment(0, 0, 0.1)).toBe(0);
    expect(numeroSegment(12.35, 12, 0.1)).toBe(3);
  });
});

describe('trancher', () => {
  it('découpe le tracé entre deux PK, à partir du PK de début de la route', () => {
    const morceau = trancher(trace, 100, 102, 105)!;
    expect(longueurKm(morceau)).toBeCloseTo(3, 3);
    expect(pkDepuisPosition(trace, 100, morceau.coordinates[0]![0]!, morceau.coordinates[0]![1]!).pk).toBeCloseTo(102, 2);
    expect(pkDepuisPosition(trace, 100, morceau.coordinates.at(-1)![0]!, morceau.coordinates.at(-1)![1]!).pk).toBeCloseTo(105, 2);
  });

  it('s’arrête au bout du tracé quand les PK le dépassent, et rend null s’il ne l’atteint pas', () => {
    const total = longueurKm(trace);
    expect(longueurKm(trancher(trace, 0, total - 1, total + 5)!)).toBeCloseTo(1, 3);
    expect(trancher(trace, 0, total + 1, total + 5)).toBeNull();
    expect(trancher(trace, 10, 10, 10)).toBeNull();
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
