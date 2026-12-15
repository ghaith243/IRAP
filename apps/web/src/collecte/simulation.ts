/**
 * Mode simulation (développement seulement) : essayer la collecte sans rouler.
 * Activé par ?simulation=1 dans l'adresse (?simulation=0 pour le couper), seulement quand import.meta.env.DEV.
 * Faux GPS : suit le tracé de la route de la campagne, à 50 km/h par défaut, avec un peu de bruit.
 * Fausse caméra : une image de test.
 */
import { distanceM, type PositionGps } from './declencheur';
import { capturerImage, type ImageCapturee } from './capture';
import type { SourceCamera, SourceGps } from './sources';

const CLE_SESSION = 'irap.simulation';

/** Vrai en développement quand l'adresse contient ?simulation=1 (retenu pour la session de l'onglet). */
export function modeSimulation(): boolean {
  if (!import.meta.env.DEV) return false;
  const demande = new URLSearchParams(window.location.search).get('simulation');
  if (demande === '1') sessionStorage.setItem(CLE_SESSION, '1');
  else if (demande === '0') sessionStorage.removeItem(CLE_SESSION);
  return sessionStorage.getItem(CLE_SESSION) === '1';
}

/** Vitesse simulée en km/h : ?vitesse=80 pour la changer, 50 par défaut. */
export function vitesseSimulee(): number {
  const v = Number(new URLSearchParams(window.location.search).get('vitesse'));
  return Number.isFinite(v) && v > 0 ? v : 50;
}

/** Générateur pseudo-aléatoire à graine (mulberry32). */
export function aleatoire(graine: number): () => number {
  let a = graine;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Coord = [number, number]; // [longitude, latitude], comme GeoJSON

/** Tracé parcouru dans le sens de la campagne : « retour » le prend à l'envers. */
export function tracePourSens(coordinates: readonly Coord[], sens: 'aller' | 'retour'): Coord[] {
  return sens === 'retour' ? [...coordinates].reverse() : [...coordinates];
}

export function longueurTraceM(coordinates: readonly Coord[]): number {
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    total += distanceM({ lat: coordinates[i - 1]![1], lon: coordinates[i - 1]![0] }, { lat: coordinates[i]![1], lon: coordinates[i]![0] });
  }
  return total;
}

/** Position et cap (degrés, 0 = nord) à `distance` mètres du début du tracé ; au bout du tracé, on s'arrête. */
export function pointSurTrace(coordinates: readonly Coord[], distance: number): { lat: number; lon: number; capDeg: number } {
  if (coordinates.length < 2) throw new Error('Il faut un tracé de deux points au moins');
  let reste = Math.max(0, distance);
  for (let i = 1; i < coordinates.length; i++) {
    const [lon0, lat0] = coordinates[i - 1]!;
    const [lon1, lat1] = coordinates[i]!;
    const segment = distanceM({ lat: lat0, lon: lon0 }, { lat: lat1, lon: lon1 });
    if (reste <= segment || i === coordinates.length - 1) {
      const f = segment === 0 ? 0 : Math.min(1, reste / segment);
      const rad = Math.PI / 180;
      const dx = (lon1 - lon0) * Math.cos(lat0 * rad);
      const dy = lat1 - lat0;
      const cap = ((Math.atan2(dx, dy) / rad) % 360 + 360) % 360;
      return { lat: lat0 + (lat1 - lat0) * f, lon: lon0 + (lon1 - lon0) * f, capDeg: cap };
    }
    reste -= segment;
  }
  throw new Error('inatteignable');
}

export interface OptionsTrajet {
  vitesseKmh?: number;
  /** Rayon du bruit de position, en mètres. */
  bruitM?: number;
  graine?: number;
}

/** Trajet simulé : donne la position GPS qu'on lirait `secondes` après le départ. */
export class TrajetSimule {
  private readonly trace: Coord[];
  private readonly vitesseMs: number;
  private readonly bruitM: number;
  private readonly alea: () => number;
  readonly longueurM: number;

  constructor(coordinates: readonly Coord[], sens: 'aller' | 'retour', options: OptionsTrajet = {}) {
    this.trace = tracePourSens(coordinates, sens);
    this.vitesseMs = (options.vitesseKmh ?? 50) / 3.6;
    this.bruitM = options.bruitM ?? 3;
    this.alea = aleatoire(options.graine ?? 1);
    this.longueurM = longueurTraceM(this.trace);
  }

  /** `enRoute` faux : le véhicule attend au départ (position qui bouge à peine, vitesse nulle). */
  position(secondes: number, horodatage: number, enRoute = true): PositionGps {
    const parcouru = enRoute ? Math.min(secondes * this.vitesseMs, this.longueurM) : 0;
    const arrive = enRoute && parcouru >= this.longueurM;
    const base = pointSurTrace(this.trace, parcouru);
    const rayon = this.bruitM * Math.sqrt(this.alea());
    const angle = 2 * Math.PI * this.alea();
    const metresParDegreLat = 111_195;
    const roule = enRoute && !arrive;
    return {
      lat: base.lat + (rayon * Math.cos(angle)) / metresParDegreLat,
      lon: base.lon + (rayon * Math.sin(angle)) / (metresParDegreLat * Math.cos((base.lat * Math.PI) / 180)),
      precisionM: 4 + this.alea() * 3,
      vitesseMs: roule ? this.vitesseMs + (this.alea() - 0.5) * 0.6 : 0,
      capDeg: base.capDeg,
      horodatage,
    };
  }
}

/** Faux GPS : 1 position par seconde le long du tracé. Il ne démarre sa route qu'au « Démarrer » de la collecte. */
export function gpsSimule(coordinates: readonly Coord[], sens: 'aller' | 'retour', options: OptionsTrajet = {}): SourceGps {
  const trajet = new TrajetSimule(coordinates, sens, options);
  let minuteur: ReturnType<typeof setInterval> | null = null;
  let depart: number | null = null;
  return {
    demarrer(surPosition) {
      minuteur = setInterval(() => {
        const maintenant = Date.now();
        surPosition(trajet.position(depart === null ? 0 : (maintenant - depart) / 1000, maintenant, depart !== null));
      }, 1000);
    },
    collecteDemarree() {
      depart = Date.now();
    },
    arreter() {
      if (minuteur !== null) clearInterval(minuteur);
      minuteur = null;
    },
  };
}

/** Fausse caméra : une image de test (dégradé, quadrillage, numéro et heure) dessinée dans un canvas. */
export function cameraSimulee(): SourceCamera {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  let minuteur: ReturnType<typeof setInterval> | null = null;
  let numero = 0;

  function dessiner() {
    const c = canvas.getContext('2d');
    if (!c) return;
    const degrade = c.createLinearGradient(0, 0, canvas.width, canvas.height);
    degrade.addColorStop(0, '#2b5876');
    degrade.addColorStop(1, '#4e4376');
    c.fillStyle = degrade;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    for (let x = 0; x <= canvas.width; x += 160) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, canvas.height);
      c.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 160) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(canvas.width, y);
      c.stroke();
    }
    c.fillStyle = '#fff';
    c.font = 'bold 72px system-ui, sans-serif';
    c.fillText('SIMULATION', 60, 130);
    c.font = '48px system-ui, sans-serif';
    c.fillText(`Image n° ${numero}`, 60, 220);
    c.fillText(new Date().toLocaleTimeString('fr-FR'), 60, 290);
  }

  return {
    async demarrer(video) {
      dessiner();
      minuteur = setInterval(dessiner, 500);
      if (canvas.captureStream) {
        video.srcObject = canvas.captureStream(2);
        await video.play().catch(() => undefined);
      }
    },
    arreter() {
      if (minuteur !== null) clearInterval(minuteur);
      minuteur = null;
    },
    actif() {
      return minuteur !== null;
    },
    async capturer(): Promise<ImageCapturee> {
      numero += 1;
      dessiner();
      return capturerImage(canvas, canvas.width, canvas.height);
    },
  };
}
