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

// ---------------------------------------------------------------------------------------------
// US-107 : point d'ancrage. Trois scénarios réalistes, joués seconde par seconde (1 Hz), avec un
// générateur pseudo-aléatoire à graine pour que les tests soient identiques à chaque exécution.
// ---------------------------------------------------------------------------------------------

/** Générateur pseudo-aléatoire (mulberry32) : même graine, mêmes tirages. */
function aleatoire(graine: number): () => number {
  let a = graine;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const M_PAR_DEG_LAT = 111_195;
const LAT0 = 33.35;
const M_PAR_DEG_LON = M_PAR_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180);

/** Position à `nordM` mètres au nord et `estM` mètres à l'est du point de départ, plus un décalage. */
function pointM(nordM: number, estM = 0, decalNordM = 0, decalEstM = 0) {
  return { lat: LAT0 + (nordM + decalNordM) / M_PAR_DEG_LAT, lon: 10.5 + (estM + decalEstM) / M_PAR_DEG_LON };
}

/** Bruit uniforme dans un disque de rayon rayonM. */
function bruitDisque(alea: () => number, rayonM: number): [number, number] {
  const r = rayonM * Math.sqrt(alea());
  const a = 2 * Math.PI * alea();
  return [r * Math.cos(a), r * Math.sin(a)];
}

describe('Declencheur : point d’ancrage (US-107)', () => {
  it('téléphone immobile avec ±8 m de bruit pendant 5 min : aucune photo après la première', () => {
    for (const vitesseMs of [null, 0]) {
      for (let graine = 1; graine <= 30; graine++) {
        const alea = aleatoire(graine);
        const d = new Declencheur(100);
        let apresLaPremiere = 0;
        for (let s = 0; s < 300; s++) {
          const [n, e] = bruitDisque(alea, 8);
          const r = d.ajouter({ ...pointM(0, 0, n, e), precisionM: 8, vitesseMs, capDeg: null, horodatage: s * 1000 });
          if (r.declenche && s > 0) apresLaPremiere++;
        }
        expect(apresLaPremiere, `graine ${graine}, vitesse ${vitesseMs}`).toBe(0);
      }
    }
  });

  /** Trajet droit à 50 km/h pendant ~2 km, 1 position par seconde : renvoie les distances vraies des photos. */
  function trajetDroit(graine: number, bruitM: number, vitesseConnue: boolean): number[] {
    const VITESSE = 50 / 3.6;
    const alea = aleatoire(graine);
    const d = new Declencheur(100);
    const photosM: number[] = [];
    for (let s = 0; s <= 150; s++) {
      const vraiM = s * VITESSE;
      const [n, e] = bruitDisque(alea, bruitM);
      const r = d.ajouter({
        ...pointM(vraiM, 0, n, e),
        precisionM: 5,
        vitesseMs: vitesseConnue ? VITESSE : null,
        capDeg: 0,
        horodatage: s * 1000,
      });
      if (r.declenche) photosM.push(vraiM);
    }
    return photosM;
  }

  it('trajet droit à 50 km/h (GPS de bonne qualité, ±2 m) : une photo tous les 100 m (± 10 m)', () => {
    for (const vitesseConnue of [false, true]) {
      for (let graine = 1; graine <= 20; graine++) {
        const photosM = trajetDroit(graine, 2, vitesseConnue);
        expect(photosM[0]).toBe(0);
        expect(photosM.length, `graine ${graine}`).toBeGreaterThanOrEqual(20);
        expect(photosM.length).toBeLessThanOrEqual(22);
        for (let i = 1; i < photosM.length; i++) {
          const ecart = photosM[i]! - photosM[i - 1]!;
          expect(Math.abs(ecart - 100), `graine ${graine}, photo ${i} : ${ecart.toFixed(1)} m`).toBeLessThanOrEqual(10);
        }
      }
    }
  });

  it('même trajet avec un bruit de ±3 m : au pire une position de retard (≈ 14 m), jamais de rafale ni de trou', () => {
    for (let graine = 1; graine <= 20; graine++) {
      const photosM = trajetDroit(graine, 3, false);
      expect(photosM.length, `graine ${graine}`).toBeGreaterThanOrEqual(19);
      expect(photosM.length).toBeLessThanOrEqual(23);
      for (let i = 1; i < photosM.length; i++) {
        const ecart = photosM[i]! - photosM[i - 1]!;
        expect(ecart, `graine ${graine}, photo ${i}`).toBeGreaterThanOrEqual(80);
        expect(ecart, `graine ${graine}, photo ${i}`).toBeLessThanOrEqual(112);
      }
    }
  });

  it('coupure GPS de 500 m : une seule photo, pas une rafale', () => {
    const VITESSE = 50 / 3.6;
    const d = new Declencheur(100);
    const declenchements: number[] = [];
    // 0 → 300 m, puis plus aucune position pendant 500 m (36 s), puis 800 → 1100 m.
    const secondes = [...Array.from({ length: 22 }, (_, i) => i), ...Array.from({ length: 22 }, (_, i) => i + 58)];
    for (const s of secondes) {
      const r = d.ajouter({ ...pointM(s * VITESSE), precisionM: 5, vitesseMs: null, capDeg: 0, horodatage: s * 1000 });
      if (r.declenche) declenchements.push(s);
    }
    const apresLaCoupure = declenchements.filter((s) => s >= 22);
    // Une photo à la première position après la coupure (s = 58), puis la suivante ~100 m plus loin.
    expect(apresLaCoupure[0]).toBe(58);
    expect(apresLaCoupure[1]! - apresLaCoupure[0]!).toBeGreaterThanOrEqual(6);
    expect(apresLaCoupure[1]! - apresLaCoupure[0]!).toBeLessThanOrEqual(8);
    expect(apresLaCoupure.length).toBe(4); // 58, 65, 72, 79 : une photo tous les 7 positions (97 m)
  });

  it('une vraie marche lente (1,5 m/s) est comptée, malgré le point d’ancrage', () => {
    const d = new Declencheur(100);
    let photos = 0;
    for (let s = 0; s <= 400; s++) {
      if (d.ajouter({ ...pointM(s * 1.5), precisionM: 5, vitesseMs: null, capDeg: 0, horodatage: s * 1000 }).declenche) photos++;
    }
    expect(photos).toBeGreaterThanOrEqual(6); // 600 m : la première + 6 pas de 100 m
    expect(photos).toBeLessThanOrEqual(7);
  });

  it('redémarre vite après un long arrêt (la vitesse n’est pas diluée par la durée de l’arrêt)', () => {
    const alea = aleatoire(7);
    const d = new Declencheur(100);
    let t = 0;
    for (; t < 600; t++) {
      const [n, e] = bruitDisque(alea, 5);
      d.ajouter({ ...pointM(0, 0, n, e), precisionM: 6, vitesseMs: null, capDeg: null, horodatage: t * 1000 });
    }
    // Départ plein nord à 10 m/s : le déplacement doit compter dès les premières secondes.
    let cumul = 0;
    for (let s = 1; s <= 8; s++) {
      cumul = d.ajouter({ ...pointM(s * 10), precisionM: 5, vitesseMs: null, capDeg: 0, horodatage: (t + s) * 1000 }).cumulM;
    }
    expect(cumul).toBeGreaterThan(50);
  });

  it('une pause puis une reprise ne compte pas le trajet de la pause et ne rafale pas', () => {
    const d = new Declencheur(100);
    d.ajouter({ ...pointM(0), precisionM: 5, vitesseMs: null, capDeg: 0, horodatage: 0 });
    d.pause();
    d.pause(); // idempotent
    d.reprendre();
    d.reprendre(); // idempotent
    const r = d.ajouter({ ...pointM(2000), precisionM: 5, vitesseMs: null, capDeg: 0, horodatage: 200_000 });
    expect(r.declenche).toBe(false);
    expect(r.cumulM).toBe(0);
  });
});
