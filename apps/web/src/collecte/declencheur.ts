/**
 * Déclenchement de la photo par la distance GPS parcourue (F1.4, US-107).
 * Logique pure, sans navigateur : testée dans declencheur.test.ts.
 *
 * Règles :
 * - une position plus imprécise que precisionMaxM est ignorée ;
 * - la première position retenue déclenche une photo, puis une tous les pasM mètres ;
 * - POINT D'ANCRAGE : quand le GPS « tremble » (téléphone immobile, ou navigateur qui ne donne pas la
 *   vitesse, fréquent sur Chrome Android), des positions voisines s'ajouteraient comme de la distance.
 *   On ne compte donc un déplacement que si la position est à plus de max(10 m, sa précision) du
 *   centre des positions déjà vues autour de l'ancrage (une moyenne : le bruit s'y annule). On ajoute
 *   alors la distance ancrage → position, et l'ancrage avance à cette position ;
 * - à l'arrêt (vitesse < 0,5 m/s), rien n'est compté. Si le navigateur ne donne pas de vitesse, elle est
 *   estimée entre l'ancrage et la nouvelle position, sur le temps écoulé depuis la dernière position
 *   restée dans le bruit ;
 * - la photo est prise dès que le cumul atteint le pas, à 10 % près (le bruit de mesure ne doit pas la
 *   retarder d'une position), et le cumul repart de zéro ensuite ;
 * - après une coupure GPS (un saut d'au moins un pas), une seule photo est prise, pas une rafale ;
 * - en pause, rien n'est compté, et la distance parcourue pendant la pause est ignorée.
 */

export interface PositionGps {
  lat: number;
  lon: number;
  precisionM: number;
  vitesseMs: number | null;
  capDeg: number | null;
  horodatage: number;
}

export interface ResultatPosition {
  retenue: boolean;
  raison: 'pause' | 'imprecise' | 'arret' | null;
  declenche: boolean;
  cumulM: number;
  prochaineDansM: number;
}

const RAYON_TERRE_M = 6_371_008.8;
const VITESSE_ARRET_MS = 0.5;
/** Bruit GPS minimal : en dessous de cette distance, une position est considérée comme immobile. */
export const BRUIT_MIN_M = 10;

/** Distance à vol d'oiseau entre deux positions (formule de haversine), en mètres. */
export function distanceM(a: Pick<PositionGps, 'lat' | 'lon'>, b: Pick<PositionGps, 'lat' | 'lon'>): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RAYON_TERRE_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export class Declencheur {
  private cumulM = 0;
  private premiere = true;
  private enPause = false;
  /** Après une pause, la prochaine position sert de nouvel ancrage sans compter de distance. */
  private reancrer = false;
  /** Dernier point d'ancrage : là où la distance a été comptée pour la dernière fois. */
  private ancrage: PositionGps | null = null;
  /** Somme des positions vues depuis l'ancrage : leur moyenne est le centre du nuage. */
  private somme = { lat: 0, lon: 0, n: 0 };
  /** Horodatage de la dernière position restée dans le bruit autour de l'ancrage. */
  private presence = 0;

  constructor(
    private readonly pasM: number,
    private readonly precisionMaxM = 20,
  ) {
    if (pasM <= 0) throw new Error('Le pas doit être positif');
  }

  pause(): void {
    this.enPause = true;
  }

  reprendre(): void {
    if (!this.enPause) return;
    this.enPause = false;
    this.reancrer = true;
  }

  ajouter(pos: PositionGps): ResultatPosition {
    if (this.enPause) return this.resultat(false, 'pause', false);
    if (pos.precisionM > this.precisionMaxM) return this.resultat(false, 'imprecise', false);

    if (this.premiere) {
      this.premiere = false;
      this.cumulM = 0;
      this.ancrer(pos);
      return this.resultat(true, null, true);
    }
    if (this.reancrer || !this.ancrage) {
      this.reancrer = false;
      this.ancrer(pos);
      return this.resultat(true, null, false);
    }

    const vitesseConnue = pos.vitesseMs;
    if (vitesseConnue !== null && vitesseConnue < VITESSE_ARRET_MS) {
      this.dansLeBruit(pos);
      return this.resultat(true, 'arret', false);
    }

    const centre = { lat: this.somme.lat / this.somme.n, lon: this.somme.lon / this.somme.n };
    if (distanceM(centre, pos) <= Math.max(BRUIT_MIN_M, pos.precisionM)) {
      this.dansLeBruit(pos);
      return this.resultat(true, 'arret', false);
    }

    // La position est sortie du bruit : c'est un vrai déplacement, sauf s'il est trop lent pour en être un.
    const trajetM = distanceM(this.ancrage, pos);
    const secondes = (pos.horodatage - this.presence) / 1000;
    const vitesseMs = vitesseConnue ?? (secondes > 0 ? trajetM / secondes : Infinity);
    if (vitesseMs < VITESSE_ARRET_MS) return this.resultat(true, 'arret', false);

    this.cumulM += trajetM;
    const coupure = trajetM >= this.pasM;
    // Tolérance : 10 % du pas, ou la moitié d'un pas GPS si c'est plus. Elle absorbe le bruit de mesure,
    // qui ferait sinon attendre une position de plus (jusqu'à 14 m à 50 km/h) pour 1 ou 2 m manquants.
    const tolerance = Math.max(0.1 * this.pasM, trajetM / 2);
    const declenche = coupure || this.cumulM >= this.pasM - tolerance;
    // Le cumul repart de zéro à chaque photo : chaque espacement est le plus proche possible du pas, sans
    // alternance d'espacements courts et longs due au reste d'une division qui ne tombe pas juste.
    if (declenche) this.cumulM = 0;
    this.ancrer(pos);
    return this.resultat(true, null, declenche);
  }

  private ancrer(pos: PositionGps): void {
    this.ancrage = pos;
    this.somme = { lat: pos.lat, lon: pos.lon, n: 1 };
    this.presence = pos.horodatage;
  }

  private dansLeBruit(pos: PositionGps): void {
    this.somme = { lat: this.somme.lat + pos.lat, lon: this.somme.lon + pos.lon, n: this.somme.n + 1 };
    this.presence = pos.horodatage;
  }

  private resultat(retenue: boolean, raison: ResultatPosition['raison'], declenche: boolean): ResultatPosition {
    return {
      retenue,
      raison,
      declenche,
      cumulM: this.cumulM,
      prochaineDansM: Math.max(0, this.pasM - this.cumulM),
    };
  }
}
