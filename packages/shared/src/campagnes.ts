/** Formes échangées entre l'API, l'application du collecteur (US-106) et l'écran des campagnes (US-105). */
import type { EtatEtoiles } from './etoiles';
import type { ClasseRoute, LigneGeoJSON, Role, Sens, StatutCampagne } from './domaine';

/** Une campagne dans la liste « mes campagnes » (GET /campaigns). */
export interface CampagneResume {
  id: string;
  routeNom: string;
  sens: Sens;
  /** Date ISO 8601. */
  date: string;
  /** Distance entre deux photos, en km. */
  pasPhotoKm: number;
  statut: StatutCampagne;
  vehicule: string;
}

/** Une campagne avec sa route et le réglage de précision GPS (GET /campaigns/:id). */
export interface CampagneDetail {
  campagne: {
    id: string;
    sens: Sens;
    /** Partie de la route à photographier (toute la route par défaut). */
    pkDebut: number;
    pkFin: number;
    /** Tracé de cette partie, dans le sens des PK croissants. */
    trace: LigneGeoJSON;
    date: string;
    vehicule: string;
    pasPhotoKm: number;
    statut: StatutCampagne;
    collecteur: { id: string; nom: string };
  };
  route: {
    id: string;
    nom: string;
    classe: ClasseRoute;
    pkDebut: number;
    pkFin: number;
    trace: LigneGeoJSON;
    /** Les tronçons couvrent toute la route (le calcul des étoiles en aura besoin). */
    tronconsComplets: boolean;
  };
  avancement: Avancement;
  couverture: Couverture;
  analyse: AnalyseIA;
  etoiles: EtatEtoiles;
  /** Statuts que l'utilisateur connecté peut donner à cette campagne (voir transitionsPossibles). */
  transitionsPossibles: StatutCampagne[];
  /** Précision GPS maximale acceptée, en mètres (paramètre collecte.precision_gps_max_m). */
  precisionMaxM: number;
}

/** Photos de l'itinéraire selon l'état de leur analyse par l'IA (US-205). */
export interface AnalyseIA {
  analysees: number;
  enAttente: number;
  erreurs: number;
}

/** Ce que les photos reçues couvrent de l'itinéraire (US-110). */
export interface Couverture {
  /** Segments de 100 m de la campagne. */
  segments: number;
  /** Segments qui ont au moins une photo. */
  avecPhoto: number;
  /** Photos trop loin du tracé, rattachées à aucun segment. */
  horsItineraire: number;
}

/** Avancement d'une campagne : photos reçues par le serveur sur photos attendues. */
export interface Avancement {
  /** Nombre de photos de la campagne reçues par le serveur (US-109). */
  photosRecues: number;
  photosAttendues: number;
}

/** Une campagne dans la liste de l'administrateur (GET /campaigns). */
export interface CampagneGestion extends CampagneResume, Avancement {
  routeId: string;
  pkDebut: number;
  pkFin: number;
  collecteur: { id: string; nom: string };
}

/** Réponse de POST et PATCH /campaigns : la campagne, avec un avertissement éventuel. */
export interface ReponseCampagne extends CampagneGestion {
  /** Présent quand les tronçons de la route sont incomplets : la campagne est créée quand même. */
  avertissement?: string;
}

export const PAS_PHOTO_DEFAUT_KM = 0.1;
export const PAS_PHOTO_MIN_KM = 0.01;
export const PAS_PHOTO_MAX_KM = 1;

export interface CorpsNouvelleCampagne {
  route: string;
  sens: Sens;
  /** Partie de la route à photographier ; absents : du début à la fin de la route. */
  pkDebut?: number;
  pkFin?: number;
  /** Date ISO 8601 (« 2026-12-20 » ou date et heure). */
  date: string;
  vehicule?: string;
  pasPhotoKm?: number;
  collecteur: string;
}

/** Tant que la campagne est préparée, tous les champs ; ensuite seulement `vehicule`. */
export type CorpsModificationCampagne = Partial<CorpsNouvelleCampagne>;

/** Deux PK qui bornent une route ou une partie de route. */
export interface EtenduePk {
  pkDebut: number;
  pkFin: number;
}

/** Partie de la route couverte par une campagne : toute la route si ses PK ne sont pas précisés. */
export function etendueCampagne(
  campagne: { pkDebut?: number | null; pkFin?: number | null },
  route: EtenduePk,
): EtenduePk {
  return { pkDebut: campagne.pkDebut ?? route.pkDebut, pkFin: campagne.pkFin ?? route.pkFin };
}

/** Champs fautifs si l'étendue sort de la route ou si ses PK sont inversés, sinon null. */
export function erreursEtendue(etendue: EtenduePk, route: EtenduePk): Partial<Record<'pkDebut' | 'pkFin', string>> | null {
  const bornes = `entre ${route.pkDebut} et ${route.pkFin}`;
  const dansLaRoute = (pk: number) => pk >= route.pkDebut && pk <= route.pkFin;
  const erreurs: Partial<Record<'pkDebut' | 'pkFin', string>> = {};
  if (!dansLaRoute(etendue.pkDebut)) erreurs.pkDebut = `Le PK de début doit être ${bornes}`;
  if (!dansLaRoute(etendue.pkFin)) erreurs.pkFin = `Le PK de fin doit être ${bornes}`;
  else if (etendue.pkFin <= etendue.pkDebut) erreurs.pkFin = 'Le PK de fin doit être supérieur au PK de début';
  return Object.keys(erreurs).length > 0 ? erreurs : null;
}

/**
 * Nombre de photos attendues sur une route ou une partie de route : arrondi supérieur de (pkFin − pkDebut) / pas, plus 1.
 * Le quotient est arrondi au millionième avant le plafond : 10,4 / 0,1 vaut 104,00000000000001 en virgule
 * flottante, et il ne faut pas compter une photo de plus pour cela.
 */
export function photosAttendues(route: { pkDebut: number; pkFin: number }, pasKm: number): number {
  const quotient = (route.pkFin - route.pkDebut) / pasKm;
  return Math.ceil(Math.round(quotient * 1e6) / 1e6) + 1;
}

/**
 * Qui peut changer le statut d'une campagne, et vers quoi.
 * `validee` n'apparaît pas : le passage à validee viendra avec la validation (F2), personne ne peut le faire pour l'instant.
 */
export const TRANSITIONS_STATUT: readonly { de: StatutCampagne; vers: StatutCampagne; role: 'collecteur' | 'administrateur' }[] = [
  // Le collecteur, sur SES campagnes.
  { de: 'preparee', vers: 'en_cours', role: 'collecteur' },
  { de: 'en_cours', vers: 'terminee', role: 'collecteur' },
  // L'administrateur rouvre une collecte incomplète.
  { de: 'terminee', vers: 'en_cours', role: 'administrateur' },
];

/**
 * Statuts que cet utilisateur peut donner à une campagne qui a le statut `de`.
 * `estSonCollecteur` : la campagne est confiée à cet utilisateur ; les transitions du collecteur l'exigent.
 */
export function transitionsPossibles(
  de: StatutCampagne,
  utilisateur: { roles: readonly Role[]; estSonCollecteur: boolean },
): StatutCampagne[] {
  return TRANSITIONS_STATUT.filter((t) => {
    if (t.de !== de) return false;
    if (t.role === 'administrateur') return utilisateur.roles.includes('administrateur');
    return utilisateur.roles.includes('collecteur') && utilisateur.estSonCollecteur;
  }).map((t) => t.vers);
}
