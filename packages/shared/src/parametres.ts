/**
 * Valeurs initiales des facteurs, bandes et seuils (cahier des charges §3.3 et §3.2).
 * Ce ne sont PAS les facteurs officiels iRAP : elles respectent le sens des fiches iRAP
 * et seront étalonnées (QL-504). Elles sont copiées en base par « npm run seed »,
 * puis modifiées par l'administrateur avec historique (US-306).
 */

/** Une tranche de vitesse : s'applique si vitesse <= max (max null = au-delà de la tranche précédente). */
export interface Tranche {
  max: number | null;
  valeur: number;
}

export const PARAMETRES_DEFAUT = {
  // Sortie de route (SR)
  'sr.probabilite': { large: 1.0, etroit: 1.4, absent: 1.8 },
  'sr.gravite.occupants': { glissiere: 3, aucun: 1, ge_5m: 1.5, lt_5m: 6 },
  'sr.gravite.motocyclistes': { glissiere: 5, aucun: 2, ge_5m: 3, lt_5m: 8 },

  // Collision frontale (CF)
  'cf.probabilite': { terre_plein: 0.1, marquage_visible: 1.0, marquage_efface: 1.6 },
  'cf.gravite.occupants': 4,
  'cf.gravite.motocyclistes': 8,

  // Collision en intersection (CI)
  'ci.probabilite': { aucune: 0, giratoire: 0.3, t_ou_x: 1.0 },
  'ci.gravite.occupants': 3,
  'ci.gravite.motocyclistes': 6,

  // Facteur de vitesse (occupants et motocyclistes)
  'vitesse.facteur': [
    { max: 50, valeur: 0.4 },
    { max: 70, valeur: 0.7 },
    { max: 90, valeur: 1.0 },
    { max: null, valeur: 1.5 },
  ],

  // Piéton le long de la route (PL)
  'pl.probabilite': { present: 0.1, absent: 1.0 },
  'pl.multiplicateur_visibles': 2,
  'pl.gravite': [
    { max: 30, valeur: 0.2 },
    { max: 40, valeur: 0.8 },
    { max: 50, valeur: 2.5 },
    { max: 70, valeur: 6 },
    { max: null, valeur: 10 },
  ],

  // Cycliste le long de la route (CL) et en intersection (CC)
  'cl.probabilite': { large: 0.3, etroit: 0.7, absent: 1.0 },
  'cl.multiplicateur_visibles': 2,
  'cc.probabilite': { aucune: 0, giratoire: 0.5, t_ou_x: 1.0 },
  'cycliste.gravite': [
    { max: 30, valeur: 1 },
    { max: 40, valeur: 3 },
    { max: 50, valeur: 7 },
    { max: 70, valeur: 15 },
    { max: null, valeur: 25 },
  ],

  // Bandes d'étoiles : bornes de 5→4, 4→3, 3→2, 2→1 étoiles (SRS < borne = plus d'étoiles)
  'bandes.occupants': [2.5, 5, 12.5, 22.5],
  'bandes.motocyclistes': [2.5, 5, 12.5, 22.5],
  'bandes.pietons': [0.2, 1, 7.5, 15],
  'bandes.cyclistes': [5, 10, 30, 60],

  // IA (F2.5, F2.11)
  'ia.seuil_confiance': 0.8,
  'ia.plan_b.propose': 0.8,
  'ia.plan_b.suggestion': 0.6,

  // Collecte (décisions de conception)
  'collecte.precision_gps_max_m': 20,
  'collecte.distance_hors_itineraire_m': 30,

  // Cartographie du risque (F4.4)
  'risque.longueur_section_km': 1,
} as const;

export type CleParametre = keyof typeof PARAMETRES_DEFAUT;

/** Valeur d'une tranche de vitesse (facteur de vitesse, gravité piéton ou cycliste). */
export function valeurTranche(tranches: readonly Tranche[], vitesseKmh: number): number {
  for (const t of tranches) {
    if (t.max === null || vitesseKmh <= t.max) return t.valeur;
  }
  throw new Error('Tranches de vitesse incomplètes : la dernière doit avoir max = null');
}

/** Nombre d'étoiles (1 à 5) d'un SRS selon ses 4 bornes croissantes. */
export function etoilesDepuisSrs(bornes: readonly number[], srs: number): number {
  let etoiles = 5;
  for (const borne of bornes) {
    if (srs >= borne) etoiles -= 1;
  }
  return etoiles;
}
