import type { LigneGeoJSON } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import {
  analyserTrace,
  comparerLongueur,
  distanceAuxVoiesM,
  pkDesPoints,
  requeteOverpass,
  voiesDepuisOverpass,
  type Voie,
} from './verification';

// ~111 m par 0,001° de latitude ; le tracé suit un méridien (lon 10,5) de 33,30 à 33,31 (≈ 1,1 km).
const lat = (i: number) => 33.3 + i * 0.001;
const trace: LigneGeoJSON = {
  type: 'LineString',
  coordinates: Array.from({ length: 11 }, (_, i) => [10.5, lat(i)] as [number, number]),
};
const voieComplete: Voie = [
  [10.5, 33.3],
  [10.5, 33.31],
];

describe('distanceAuxVoiesM', () => {
  it('mesure la distance à la voie la plus proche, en mètres', () => {
    // 0,0003° de longitude ≈ 28 m à cette latitude
    const d = distanceAuxVoiesM([10.5003, 33.305], [voieComplete]);
    expect(d).toBeGreaterThan(25);
    expect(d).toBeLessThan(31);
  });

  it("renvoie l'infini sans aucune voie", () => {
    expect(distanceAuxVoiesM([10.5, 33.3], [])).toBe(Infinity);
  });
});

describe('pkDesPoints', () => {
  it('cumule la distance à partir du PK de début', () => {
    const pks = pkDesPoints(trace, 100);
    expect(pks[0]).toBe(100);
    expect(pks[10]).toBeCloseTo(101.11, 1);
  });
});

describe('analyserTrace', () => {
  it('trouve 100 % des points sur une voie qui suit le tracé', () => {
    const a = analyserTrace(trace, 0, [voieComplete]);
    expect(a.part).toBe(1);
    expect(a.portions).toEqual([]);
  });

  it("liste la portion qui s'écarte, avec ses PK de début et de fin", () => {
    // La voie ne couvre que les points 0 à 4 et 8 à 10 : les points 5, 6 et 7 sont à > 30 m.
    const voies: Voie[] = [
      [
        [10.5, lat(0)],
        [10.5, lat(4)],
      ],
      [
        [10.5, lat(8)],
        [10.5, lat(10)],
      ],
    ];
    const a = analyserTrace(trace, 100, voies);
    expect(a.nbPoints).toBe(11);
    expect(a.nbProches).toBe(8);
    expect(a.part).toBeCloseTo(8 / 11);
    expect(a.portions).toHaveLength(1);
    expect(a.portions[0]).toMatchObject({ nbPoints: 3 });
    expect(a.portions[0]!.pkDebut).toBeCloseTo(100.56, 1);
    expect(a.portions[0]!.pkFin).toBeCloseTo(100.78, 1);
  });

  it('compte tout le tracé comme écarté quand aucune voie n’est trouvée', () => {
    const a = analyserTrace(trace, 0, []);
    expect(a.part).toBe(0);
    expect(a.portions).toHaveLength(1);
    expect(a.portions[0]!.nbPoints).toBe(11);
  });
});

describe('comparerLongueur', () => {
  it('accepte jusqu’à 2 % d’écart', () => {
    expect(comparerLongueur(24.95, 452.1, 476.7).ok).toBe(true);
    expect(comparerLongueur(37.5, 452.1, 494.8)).toMatchObject({ ok: false, attenduKm: expect.closeTo(42.7, 5) });
  });
});

describe('requeteOverpass', () => {
  it('filtre sur la valeur exacte du ref, dans l’emprise élargie du tracé', () => {
    const q = requeteOverpass(['RN1', 'RN1-RN19'], trace, 0.01);
    expect(q).toContain('["ref"~"^(RN1|RN1-RN19)$"]');
    expect(q).toContain('(33.290000,10.490000,33.320000,10.510000)');
    expect(q).toContain('out geom;');
  });

  it('échappe les caractères spéciaux et refuse une liste vide', () => {
    expect(requeteOverpass(['RN 1 (x)'], trace)).toContain('RN 1 \\(x\\)');
    expect(() => requeteOverpass([], trace)).toThrow(/ref/);
  });
});

describe('voiesDepuisOverpass', () => {
  it('convertit les voies en [longitude, latitude] et ignore le reste', () => {
    const voies = voiesDepuisOverpass({
      elements: [
        { type: 'way', geometry: [{ lat: 33.3, lon: 10.5 }, { lat: 33.31, lon: 10.5 }] },
        { type: 'node', lat: 1, lon: 2 },
        { type: 'way', geometry: [{ lat: 33.3, lon: 10.5 }] },
      ],
    });
    expect(voies).toEqual([[[10.5, 33.3], [10.5, 33.31]]]);
  });

  it('refuse une réponse sans « elements »', () => {
    expect(() => voiesDepuisOverpass({ remark: 'erreur' })).toThrow(/illisible/);
  });
});
