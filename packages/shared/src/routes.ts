/** Formes échangées entre l'API des routes (US-103, US-104) et l'écran d'administration. */
import type { ClasseRoute, LigneGeoJSON } from './domaine';
import type { Troncon } from './troncons';

/** Une route dans la liste (GET /routes). `trace` n'y figure qu'avec ?trace=1 (pour la carte de toutes les routes). */
export interface RouteResume {
  id: string;
  nom: string;
  classe: ClasseRoute;
  pkDebut: number;
  pkFin: number;
  /** Longueur réelle du tracé, en km. */
  longueurTraceKm: number;
  nbTroncons: number;
  /** Les tronçons couvrent-ils toute la route sans trou ni chevauchement ? */
  tronconsComplets: boolean;
  nbCampagnes: number;
  demo: boolean;
  trace?: LigneGeoJSON;
}

/** Un tronçon avec sa géométrie, découpée sur le tracé par ses PK (null si le tracé ne l'atteint pas). */
export interface TronconRoute extends Troncon {
  geometrie: LigneGeoJSON | null;
}

/** Une route avec son tracé et ses tronçons (GET /routes/:id et réponses d'écriture). */
export interface RouteDetail extends RouteResume {
  trace: LigneGeoJSON;
  troncons: TronconRoute[];
  /** Écart relatif entre la longueur du tracé et l'étendue des PK (0,02 = 2 %). */
  ecartLongueur: number;
  /** Problèmes des tronçons, en clair (verifierTroncons) : vide si tout va bien. */
  problemesTroncons: string[];
  /** PUT /routes/:id/troncons, quand des campagnes existent. */
  avertissement?: string;
}

export interface CorpsNouvelleRoute {
  nom: string;
  classe: ClasseRoute;
  pkDebut: number;
  pkFin: number;
  /** LineString, Feature ou FeatureCollection d'une seule ligne. */
  trace: unknown;
}

/** PATCH /routes/:id : seuls les champs présents changent ; trace et PK sont refusés (409) s'il existe des campagnes. */
export type CorpsModificationRoute = Partial<CorpsNouvelleRoute>;
