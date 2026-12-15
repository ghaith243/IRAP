/**
 * Déclenchement de la photo par la distance GPS parcourue (F1.4).
 * Logique pure, sans navigateur : testée dans declencheur.test.ts.
 *
 * Règles (document de conception, « Algorithmes clés ») :
 * - une position plus imprécise que precisionMaxM est ignorée ;
 * - à l'arrêt (vitesse < 0,5 m/s), la distance n'est pas comptée (le GPS « tremble » sur place) ;
 * - la première position retenue déclenche une photo, puis une tous les pasM mètres ;
 * - après une coupure GPS (grand saut), une seule photo est prise, pas une rafale ;
 * - en pause, rien n'est compté et la distance parcourue pendant la pause est ignorée.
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
  private derniere: PositionGps | null = null;
  private premiere = true;
  private enPause = false;

  constructor(
    private readonly pasM: number,
    private readonly precisionMaxM = 20,
  ) {
    if (pasM <= 0) throw new Error('Le pas doit être positif');
  }

  pause(): void {
    this.enPause = true;
    this.derniere = null;
  }

  reprendre(): void {
    this.enPause = false;
  }

  ajouter(pos: PositionGps): ResultatPosition {
    if (this.enPause) return this.resultat(false, 'pause', false);
    if (pos.precisionM > this.precisionMaxM) return this.resultat(false, 'imprecise', false);

    if (this.premiere) {
      this.premiere = false;
      this.derniere = pos;
      this.cumulM = 0;
      return this.resultat(true, null, true);
    }

    if (pos.vitesseMs !== null && pos.vitesseMs < VITESSE_ARRET_MS && this.derniere) {
      return this.resultat(true, 'arret', false);
    }

    if (this.derniere) this.cumulM += distanceM(this.derniere, pos);
    this.derniere = pos;

    if (this.cumulM >= this.pasM) {
      this.cumulM %= this.pasM;
      return this.resultat(true, null, true);
    }
    return this.resultat(true, null, false);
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
