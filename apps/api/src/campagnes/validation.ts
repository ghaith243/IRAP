/** Contrôle des corps de POST /campaigns et PATCH /campaigns/:id (US-105). */
import { PAS_PHOTO_DEFAUT_KM, PAS_PHOTO_MAX_KM, PAS_PHOTO_MIN_KM, SENS, type Sens } from '@irap/shared';
import mongoose from 'mongoose';

export type Champs = Record<string, string>;

export interface DonneesCampagne {
  route?: string;
  sens?: Sens;
  pkDebut?: number;
  pkFin?: number;
  date?: Date;
  vehicule?: string;
  pasPhotoKm?: number;
  collecteur?: string;
}

const CHAMPS = ['route', 'sens', 'pkDebut', 'pkFin', 'date', 'vehicule', 'pasPhotoKm', 'collecteur'] as const;
const VEHICULE_MAX = 100;
const estNombre = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const estIdentifiant = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{24}$/i.test(x) && mongoose.isValidObjectId(x);

/** « 2026-12-20 » ou « 2026-12-20T08:00:00Z » : une date ISO 8601, pas n'importe quel texte que Date accepterait. */
function lireDate(x: unknown): Date | null {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/.test(x)) return null;
  const d = new Date(x);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * `complet` : route, sens, date et collecteur sont obligatoires (création) ; le véhicule vaut « » et le pas 0,1 km
 * s'ils manquent. Sinon seuls les champs présents sont contrôlés (modification).
 * Ne vérifie que la forme : l'existence de la route et la qualité du collecteur sont contrôlées avec la base.
 */
export function validerCampagne(corps: unknown, complet: boolean): { donnees: DonneesCampagne } | { champs: Champs } {
  if (typeof corps !== 'object' || corps === null || Array.isArray(corps)) return { champs: { corps: 'Un objet JSON est attendu' } };
  const c = corps as Record<string, unknown>;
  const champs: Champs = {};
  const donnees: DonneesCampagne = {};

  for (const cle of Object.keys(c)) {
    if (!(CHAMPS as readonly string[]).includes(cle)) {
      champs[cle] = cle === 'statut' ? 'Le statut se change par PATCH /campaigns/:id/statut' : 'Champ non autorisé';
    }
  }
  const present = (cle: string) => complet || c[cle] !== undefined;

  if (present('route')) {
    if (!estIdentifiant(c.route)) champs.route = 'La route est obligatoire (identifiant)';
    else donnees.route = c.route;
  }
  if (present('sens')) {
    if (typeof c.sens !== 'string' || !(SENS as readonly string[]).includes(c.sens)) champs.sens = `Le sens doit être ${SENS.join(' ou ')}`;
    else donnees.sens = c.sens as Sens;
  }
  // Facultatifs : sans eux, la campagne couvre toute la route. Les bornes sont contrôlées avec la route (routes.ts).
  for (const cle of ['pkDebut', 'pkFin'] as const) {
    if (c[cle] === undefined) continue;
    if (!estNombre(c[cle]) || c[cle] < 0) champs[cle] = 'Le PK est un nombre positif, en km';
    else donnees[cle] = c[cle];
  }
  if (present('date')) {
    const date = lireDate(c.date);
    if (!date) champs.date = 'La date est obligatoire (AAAA-MM-JJ)';
    else donnees.date = date;
  }
  if (complet || c.vehicule !== undefined) {
    if (c.vehicule === undefined) donnees.vehicule = '';
    else if (typeof c.vehicule !== 'string' || c.vehicule.trim().length > VEHICULE_MAX) {
      champs.vehicule = `Le véhicule est un texte de ${VEHICULE_MAX} caractères au plus`;
    } else donnees.vehicule = c.vehicule.trim();
  }
  if (complet || c.pasPhotoKm !== undefined) {
    if (c.pasPhotoKm === undefined) donnees.pasPhotoKm = PAS_PHOTO_DEFAUT_KM;
    else if (!estNombre(c.pasPhotoKm) || c.pasPhotoKm < PAS_PHOTO_MIN_KM || c.pasPhotoKm > PAS_PHOTO_MAX_KM) {
      champs.pasPhotoKm = `Le pas entre deux photos va de ${PAS_PHOTO_MIN_KM} à ${PAS_PHOTO_MAX_KM} km`;
    } else donnees.pasPhotoKm = c.pasPhotoKm;
  }
  if (present('collecteur')) {
    if (!estIdentifiant(c.collecteur)) champs.collecteur = 'Le collecteur est obligatoire (identifiant)';
    else donnees.collecteur = c.collecteur;
  }

  if (!complet && Object.keys(champs).length === 0 && Object.keys(donnees).length === 0) champs.corps = 'Aucun champ à modifier';
  return Object.keys(champs).length > 0 ? { champs } : { donnees };
}
