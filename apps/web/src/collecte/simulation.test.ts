import { describe, expect, it } from 'vitest';
import { Declencheur, distanceM } from './declencheur';
import { TrajetSimule, longueurTraceM, pointSurTrace, tracePourSens } from './simulation';

// Une route de ~2,4 km avec un coude : 1,5 km vers le nord, puis 0,9 km vers l'est.
const LAT0 = 33.35;
const M_PAR_DEG = 111_195;
const route: [number, number][] = [
  [10.5, LAT0],
  [10.5, LAT0 + 1500 / M_PAR_DEG],
  [10.5 + 900 / (M_PAR_DEG * Math.cos((LAT0 * Math.PI) / 180)), LAT0 + 1500 / M_PAR_DEG],
];

describe('longueurTraceM et pointSurTrace', () => {
  it('mesure la route', () => {
    expect(longueurTraceM(route)).toBeCloseTo(2400, -1);
  });

  it('place un point à la distance demandée, avec le bon cap', () => {
    const debut = pointSurTrace(route, 0);
    const milieu = pointSurTrace(route, 750);
    expect(distanceM(debut, milieu)).toBeCloseTo(750, 0);
    expect(milieu.capDeg).toBeCloseTo(0, 0); // plein nord
    const apresCoude = pointSurTrace(route, 2000);
    expect(apresCoude.capDeg).toBeCloseTo(90, 0); // plein est
  });

  it('s’arrête au bout du tracé et reste au départ pour une distance négative', () => {
    const fin = pointSurTrace(route, 99_999);
    expect(fin.lon).toBeCloseTo(route[2]![0], 6);
    expect(pointSurTrace(route, -5).lat).toBeCloseTo(LAT0, 6);
  });

  it('refuse un tracé d’un seul point', () => {
    expect(() => pointSurTrace([[10.5, 33.3]], 10)).toThrow();
  });
});

describe('tracePourSens', () => {
  it('prend le tracé à l’envers pour le retour', () => {
    expect(tracePourSens(route, 'retour')[0]).toEqual(route[2]);
    expect(tracePourSens(route, 'aller')[0]).toEqual(route[0]);
  });
});

describe('TrajetSimule', () => {
  it('avance à 50 km/h le long de la route avec des positions précises et un peu de bruit', () => {
    const t = new TrajetSimule(route, 'aller', { vitesseKmh: 50, bruitM: 3 });
    const p = t.position(60, 60_000);
    const attendu = pointSurTrace(route, (50 / 3.6) * 60);
    expect(distanceM(p, attendu)).toBeLessThanOrEqual(3.01);
    expect(p.precisionM).toBeGreaterThanOrEqual(4);
    expect(p.precisionM).toBeLessThanOrEqual(7);
    expect(p.vitesseMs).toBeCloseTo(50 / 3.6, 0);
  });

  it('attend au départ, à l’arrêt, tant que la collecte n’a pas démarré', () => {
    const t = new TrajetSimule(route, 'aller');
    const p = t.position(500, 500_000, false);
    expect(distanceM(p, { lat: LAT0, lon: 10.5 })).toBeLessThanOrEqual(3.01);
    expect(p.vitesseMs).toBe(0);
  });

  it('suit la route à l’envers pour un retour, et s’arrête à l’arrivée', () => {
    const t = new TrajetSimule(route, 'retour');
    expect(distanceM(t.position(0, 0), { lat: route[2]![1], lon: route[2]![0] })).toBeLessThanOrEqual(3.01);
    const fin = t.position(10_000, 10_000_000);
    expect(distanceM(fin, { lat: LAT0, lon: 10.5 })).toBeLessThanOrEqual(3.01);
    expect(fin.vitesseMs).toBe(0);
  });

  it('1 km simulé donne environ 10 photos avec le déclencheur', () => {
    const t = new TrajetSimule(route, 'aller', { vitesseKmh: 50, bruitM: 3, graine: 5 });
    const d = new Declencheur(100, 20);
    let photos = 0;
    const secondes = Math.ceil(1000 / (50 / 3.6)); // 72 s ≈ 1 km
    for (let s = 0; s <= secondes; s++) if (d.ajouter(t.position(s, s * 1000)).declenche) photos++;
    expect(photos).toBeGreaterThanOrEqual(9);
    expect(photos).toBeLessThanOrEqual(11);
  });
});
