/** Valeurs fermées du domaine, partagées par les modèles de l'API et les écrans. */

export const ROLES = ['administrateur', 'collecteur', 'valideur', 'consultant'] as const;
export type Role = (typeof ROLES)[number];

export const CLASSES_ROUTE = ['RN', 'RR', 'RL'] as const;
export type ClasseRoute = (typeof CLASSES_ROUTE)[number];

export const SENS = ['aller', 'retour'] as const;
export type Sens = (typeof SENS)[number];

export const STATUTS_CAMPAGNE = ['preparee', 'en_cours', 'terminee', 'validee'] as const;
export type StatutCampagne = (typeof STATUTS_CAMPAGNE)[number];

export const STATUTS_IA = ['en_attente', 'analysee', 'erreur'] as const;
export type StatutIA = (typeof STATUTS_IA)[number];

export const GRAVITES = ['deces', 'blessure_grave', 'blessure_legere'] as const;
export type Gravite = (typeof GRAVITES)[number];

export const USAGERS = ['vehicule', 'motocycliste', 'pieton', 'cycliste'] as const;
export type Usager = (typeof USAGERS)[number];

export const CATEGORIES_USAGERS = ['occupants', 'motocyclistes', 'pietons', 'cyclistes'] as const;
export type CategorieUsagers = (typeof CATEGORIES_USAGERS)[number];

/** Pas de découpage des segments (F1.7) et des sections d'analyse (F4.4), en km. */
export const PAS_SEGMENT_KM = 0.1;
export const LONGUEUR_SECTION_KM = 1;

/** Une ligne GeoJSON (tracé d'une route, géométrie d'un segment). Coordonnées [longitude, latitude]. */
export interface LigneGeoJSON {
  type: 'LineString';
  coordinates: [number, number][];
}
