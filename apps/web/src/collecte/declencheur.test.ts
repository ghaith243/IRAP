import { describe, expect, it } from 'vitest';
import { Declencheur, distanceM, type PositionGps } from './declencheur';

// Un pas de 0,0001° de latitude ≈ 11,12 m. On avance plein nord à 20 m/s (72 km/h).
const METRES_PAR_PAS = distanceM({ lat: 33, lon: 10.5 }, { lat: 33.0001, lon: 10.5 });

function position(pas: number, extra: Partial<PositionGps> = {}): PositionGps {
  return { lat: 33 + pas * 0.0001, lon: 10.5, precisionM: 5, vitesseMs: 20, capDeg: 0, horodatage: pas * 1000, ...extra };
}

/** Fait rouler le déclencheur de 0 à n pas et renvoie les pas où une photo a été prise. */
function rouler(d: Declencheur, n: number): number[] {
  const photos: number[] = [];
  for (let i = 0; i <= n; i++) if (d.ajouter(position(i)).declenche) photos.push(i);
  return photos;
}

describe('distanceM', () => {
  it('mesure environ 11,1 m pour 0,0001° de latitude', () => {
    expect(METRES_PAR_PAS).toBeCloseTo(11.12, 1);
  });
});

describe('Declencheur', () => {
  it('prend une photo au départ puis tous les 100 m', () => {
    const photos = rouler(new Declencheur(100), 30); // ≈ 333 m parcourus
    expect(photos).toHaveLength(4); // 0, ~100, ~200, ~300 m
    expect(photos[0]).toBe(0);
    expect(photos[1]! * METRES_PAR_PAS).toBeGreaterThanOrEqual(100);
    expect(photos[1]! * METRES_PAR_PAS).toBeLessThan(100 + METRES_PAR_PAS);
  });

  it('ignore les positions trop imprécises', () => {
    const d = new Declencheur(100, 20);
    d.ajouter(position(0));
    const r = d.ajouter(position(5, { precisionM: 35 }));
    expect(r).toMatchObject({ retenue: false, raison: 'imprecise', declenche: false });
  });

  it('ne compte pas la distance à l’arrêt (GPS qui tremble)', () => {
    const d = new Declencheur(100);
    d.ajouter(position(0));
    for (let i = 0; i < 50; i++) {
      const tremblement = position(i % 2 ? 1 : 0, { vitesseMs: 0.1 });
      expect(d.ajouter(tremblement).declenche).toBe(false);
    }
    expect(d.ajouter(position(1)).cumulM).toBeLessThan(15);
  });

  it('ne compte rien pendant la pause, ni la distance parcourue pendant la pause', () => {
    const d = new Declencheur(100);
    d.ajouter(position(0));
    d.ajouter(position(5)); // ~56 m
    d.pause();
    expect(d.ajouter(position(20)).raison).toBe('pause');
    d.reprendre();
    const r = d.ajouter(position(40)); // reprise loin : cette distance ne compte pas
    expect(r.declenche).toBe(false);
    expect(r.cumulM).toBeCloseTo(5 * METRES_PAR_PAS, 0);
  });

  it('ne prend qu’une photo après une coupure GPS (grand saut)', () => {
    const d = new Declencheur(100);
    d.ajouter(position(0));
    const r = d.ajouter(position(100)); // saut de ~1,1 km
    expect(r.declenche).toBe(true);
    expect(r.cumulM).toBeLessThan(100);
  });

  it('refuse un pas nul', () => {
    expect(() => new Declencheur(0)).toThrow();
  });
});
