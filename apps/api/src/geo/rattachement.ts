/**
 * Rattachement d'une photo à son segment de 100 m, et vitesse du véhicule de collecte (F1.7, US-110).
 * Logique pure, sans base : testée dans rattachement.test.ts.
 */
import { PAS_SEGMENT_KM, type LigneGeoJSON } from '@irap/shared';
import { decouper, numeroSegment, pkDepuisPosition, trancher, type Etendue, type Morceau } from './pk';

export interface RouteTracee extends Etendue {
  trace: LigneGeoJSON;
}

/** Tracé de la partie de route couverte par une campagne. */
function traceCampagne(route: RouteTracee, etendue: Etendue): LigneGeoJSON {
  const partie = trancher(route.trace, route, etendue.pkDebut, etendue.pkFin);
  if (!partie) throw new Error(`Les PK ${etendue.pkDebut} à ${etendue.pkFin} sont hors de la route`);
  return partie;
}

/** Segments de 100 m d'une campagne, numérotés depuis son PK de début quel que soit le sens de circulation. */
export function segmentsDeCampagne(route: RouteTracee, etendue: Etendue): Morceau[] {
  return decouper(traceCampagne(route, etendue), etendue.pkDebut, etendue.pkFin, PAS_SEGMENT_KM);
}

/** Nombre de segments, sans calculer leur géométrie. */
export const nombreSegments = (etendue: Etendue): number => numeroSegment(etendue.pkFin, etendue, PAS_SEGMENT_KM) + 1;

export type Rattachement = { horsItineraire: false; pk: number; numero: number } | { horsItineraire: true; pk: null; numero: null };

/**
 * Projette une photo sur la partie de route de la campagne. Au-delà de distanceMaxM du tracé, elle est hors itinéraire.
 * Une photo prise juste avant le début (ou après la fin) reste donc dans le premier (ou le dernier) segment.
 */
export function rattacher(route: RouteTracee, etendue: Etendue, position: [number, number], distanceMaxM: number): Rattachement {
  const { pk, distanceAuTraceM } = pkDepuisPosition(traceCampagne(route, etendue), etendue, position[0], position[1]);
  if (distanceAuTraceM > distanceMaxM) return { horsItineraire: true, pk: null, numero: null };
  return { horsItineraire: false, pk, numero: numeroSegment(pk, etendue, PAS_SEGMENT_KM) };
}

export interface PointVitesse {
  prisLe: Date;
  pk: number | null;
  /** Vitesse instantanée du GPS ; null si le navigateur ne la donne pas. */
  vitesseKmh: number | null;
}

/** Au-delà, il y a eu une pause ou une coupure : les deux photos ne décrivent plus le même trajet. */
const TRAJET_MAX_MS = 60_000;

/**
 * Vitesse du véhicule sur le trajet qui mène à une photo.
 * - les vitesses GPS des deux bouts sont connues : leur moyenne (la vitesse GPS est plus fiable que la position) ;
 * - sinon : distance parcourue ÷ temps ;
 * - pas de photo précédente assez proche : la vitesse GPS de la photo, si elle existe.
 */
export function vitesseTrajet(photo: PointVitesse, precedente: PointVitesse | null): number | null {
  const duree = precedente ? photo.prisLe.getTime() - precedente.prisLe.getTime() : 0;
  if (!precedente || duree <= 0 || duree > TRAJET_MAX_MS) return photo.vitesseKmh;
  if (photo.vitesseKmh !== null && precedente.vitesseKmh !== null) return (photo.vitesseKmh + precedente.vitesseKmh) / 2;
  if (photo.pk === null || precedente.pk === null) return photo.vitesseKmh;
  return Math.abs(photo.pk - precedente.pk) / (duree / 3_600_000);
}

/** Moyenne des vitesses connues, au dixième de km/h ; null s'il n'y en a aucune. */
export function moyenneKmh(vitesses: (number | null)[]): number | null {
  const connues = vitesses.filter((v): v is number => v !== null);
  if (connues.length === 0) return null;
  return Math.round((connues.reduce((s, v) => s + v, 0) / connues.length) * 10) / 10;
}
