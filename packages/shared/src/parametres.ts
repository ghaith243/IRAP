/**
 * Valeurs initiales des facteurs, bandes et seuils (cahier des charges §3.3 et §3.2).
 * Ce ne sont PAS les facteurs officiels iRAP : elles respectent le sens des fiches iRAP
 * et seront étalonnées (QL-504). Elles sont copiées en base par « npm run seed »,
 * puis modifiées par l'administrateur avec historique (US-306).
 */

import { LONGUEUR_SECTION_MAX_KM, LONGUEUR_SECTION_MIN_KM } from './sections';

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

  // Statistiques (F3.4) : part des parcours à 3 étoiles ou plus visée d'ici 2030 (plan mondial de l'ONU)
  'stats.cible_3_etoiles': 0.75,

  // Collecte (décisions de conception)
  'collecte.precision_gps_max_m': 20,
  'collecte.distance_hors_itineraire_m': 30,

  // Cartographie du risque (F4.4)
  'risque.longueur_section_km': 1,
  // Niveaux de risque (F4.7) : bornes vert→jaune, jaune→orange, orange→rouge, rouge→noir (valeur < borne = niveau plus bas).
  // Le cahier des charges ne les chiffre pas : valeurs provisoires, à reprendre de la spécification iRAP de cartographie du risque.
  // Avec elles, l'exemple du cahier des charges (densité 0,8 ; risque 0,37) est « rouge ».
  'niveaux.densite': [0.1, 0.25, 0.5, 1],
  'niveaux.risque_trafic': [0.05, 0.1, 0.2, 0.4],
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

/** Valeur d'un paramètre : un nombre, un facteur par valeur d'attribut, des tranches de vitesse ou 4 bornes d'étoiles. */
export type ValeurParametre = number | Record<string, number> | readonly Tranche[] | readonly number[];

export const CLES_PARAMETRES = Object.keys(PARAMETRES_DEFAUT) as CleParametre[];
export const estCleParametre = (cle: string): cle is CleParametre => Object.hasOwn(PARAMETRES_DEFAUT, cle);

/** Nom de chaque paramètre à l'écran, rangé par groupe (US-306). */
export const GROUPES_PARAMETRES: readonly { titre: string; parametres: Partial<Record<CleParametre, string>> }[] = [
  {
    titre: 'Sortie de route',
    parametres: {
      'sr.probabilite': 'Probabilité, selon l’accotement',
      'sr.gravite.occupants': 'Gravité pour les occupants, selon l’obstacle',
      'sr.gravite.motocyclistes': 'Gravité pour les motocyclistes, selon l’obstacle',
    },
  },
  {
    titre: 'Collision frontale',
    parametres: {
      'cf.probabilite': 'Probabilité, selon la séparation des deux sens',
      'cf.gravite.occupants': 'Gravité pour les occupants',
      'cf.gravite.motocyclistes': 'Gravité pour les motocyclistes',
    },
  },
  {
    titre: 'Collision en intersection',
    parametres: {
      'ci.probabilite': 'Probabilité, selon l’intersection',
      'ci.gravite.occupants': 'Gravité pour les occupants',
      'ci.gravite.motocyclistes': 'Gravité pour les motocyclistes',
    },
  },
  { titre: 'Vitesse', parametres: { 'vitesse.facteur': 'Facteur de vitesse, occupants et motocyclistes' } },
  {
    titre: 'Piétons',
    parametres: {
      'pl.probabilite': 'Probabilité, selon le trottoir',
      'pl.multiplicateur_visibles': 'Multiplicateur si des piétons sont visibles',
      'pl.gravite': 'Gravité, selon la vitesse',
    },
  },
  {
    titre: 'Cyclistes',
    parametres: {
      'cl.probabilite': 'Probabilité le long de la route, selon l’accotement',
      'cl.multiplicateur_visibles': 'Multiplicateur si des cyclistes sont visibles',
      'cc.probabilite': 'Probabilité en intersection',
      'cycliste.gravite': 'Gravité, selon la vitesse',
    },
  },
  {
    titre: 'Bandes d’étoiles',
    parametres: {
      'bandes.occupants': 'Occupants',
      'bandes.motocyclistes': 'Motocyclistes',
      'bandes.pietons': 'Piétons',
      'bandes.cyclistes': 'Cyclistes',
    },
  },
  {
    titre: 'Intelligence artificielle',
    parametres: {
      'ia.seuil_confiance': 'Confiance sous laquelle une proposition est « à contrôler »',
      'ia.plan_b.propose': 'Plan B : précision à partir de laquelle l’IA propose',
      'ia.plan_b.suggestion': 'Plan B : précision à partir de laquelle l’IA suggère',
    },
  },
  {
    titre: 'Statistiques',
    parametres: { 'stats.cible_3_etoiles': 'Part visée à 3 étoiles ou plus d’ici 2030 (0,75 pour 75 %)' },
  },
  {
    titre: 'Collecte et risque',
    parametres: {
      'collecte.precision_gps_max_m': 'Précision GPS au-delà de laquelle une position est ignorée (m)',
      'collecte.distance_hors_itineraire_m': 'Distance au tracé d’une photo « hors itinéraire » (m)',
      'risque.longueur_section_km': 'Longueur d’une section d’analyse (km)',
    },
  },
  {
    titre: 'Niveaux de risque',
    parametres: {
      'niveaux.densite': 'Densité d’accidents (F&SI par km et par an)',
      'niveaux.risque_trafic': 'Risque rapporté au trafic (F&SI par million de km parcourus)',
    },
  },
];

export interface ChangementParametre {
  ancienneValeur: ValeurParametre;
  nouvelleValeur: ValeurParametre;
  /** Nom de l'administrateur, null si son compte n'existe plus. */
  auteur: string | null;
  le: string;
}

/** Un paramètre dans GET /parameters et dans la réponse de PATCH /parameters/:key. */
export interface ParametreLu {
  cle: CleParametre;
  valeur: ValeurParametre;
  /** Valeur du cahier des charges, pour y revenir. */
  defaut: ValeurParametre;
  /** Du plus récent au plus ancien. */
  historique: ChangementParametre[];
}

const estNombre = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const croissant = (xs: readonly number[]) => xs.every((x, i) => i === 0 || x > xs[i - 1]!);
const estListe = (x: unknown): x is readonly unknown[] => Array.isArray(x);

/**
 * Contrôle une nouvelle valeur : elle doit avoir la même forme que la valeur d'origine, sinon le calcul des étoiles
 * planterait ou donnerait un résultat absurde. Renvoie la valeur nettoyée, ou l'erreur en clair.
 */
export function verifierParametre(cle: CleParametre, valeur: unknown): { valeur: ValeurParametre } | { erreur: string } {
  const defaut: ValeurParametre = PARAMETRES_DEFAUT[cle];

  if (typeof defaut === 'number') {
    if (!estNombre(valeur)) return { erreur: 'Un nombre est attendu' };
    if (cle.startsWith('ia.') || cle.startsWith('stats.')) return valeur > 0 && valeur <= 1 ? { valeur } : { erreur: 'Un nombre entre 0 et 1 est attendu (0,8 pour 80 %)' };
    if (cle === 'risque.longueur_section_km') {
      return valeur >= LONGUEUR_SECTION_MIN_KM && valeur <= LONGUEUR_SECTION_MAX_KM
        ? { valeur }
        : { erreur: `Une longueur de ${LONGUEUR_SECTION_MIN_KM} à ${LONGUEUR_SECTION_MAX_KM} km est attendue` };
    }
    if (cle.endsWith('multiplicateur_visibles')) return valeur >= 1 ? { valeur } : { erreur: 'Le multiplicateur vaut au moins 1' };
    return valeur > 0 ? { valeur } : { erreur: 'Un nombre supérieur à 0 est attendu' };
  }

  if (cle.startsWith('bandes.') || cle.startsWith('niveaux.')) {
    if (!estListe(valeur) || valeur.length !== 4 || !valeur.every(estNombre)) return { erreur: 'Quatre nombres sont attendus' };
    return valeur[0]! > 0 && croissant(valeur) ? { valeur: [...valeur] } : { erreur: 'Les bornes doivent être supérieures à 0 et de plus en plus grandes' };
  }

  if (estListe(defaut)) {
    if (!estListe(valeur) || valeur.length !== defaut.length) return { erreur: `${defaut.length} tranches de vitesse sont attendues` };
    const tranches = valeur.map((t) => (t && typeof t === 'object' ? { max: (t as Tranche).max, valeur: (t as Tranche).valeur } : { max: 0, valeur: NaN }));
    if (!tranches.every((t) => estNombre(t.valeur) && t.valeur >= 0)) return { erreur: 'Chaque tranche a un facteur supérieur ou égal à 0' };
    const bornes = tranches.slice(0, -1).map((t) => t.max);
    if (tranches.at(-1)!.max !== null || !bornes.every(estNombre)) return { erreur: 'Chaque tranche a une vitesse, sauf la dernière' };
    return bornes[0]! > 0 && croissant(bornes) ? { valeur: tranches } : { erreur: 'Les vitesses doivent être supérieures à 0 et de plus en plus grandes' };
  }

  const recus = (valeur && typeof valeur === 'object' ? valeur : {}) as Record<string, unknown>;
  const noms = Object.keys(defaut);
  if (Object.keys(recus).length !== noms.length || !noms.every((n) => estNombre(recus[n]) && recus[n] >= 0)) {
    return { erreur: `Un nombre supérieur ou égal à 0 est attendu pour : ${noms.join(', ')}` };
  }
  // Toujours dans le même ordre : deux valeurs égales s'écrivent pareil.
  return { valeur: Object.fromEntries(noms.map((n) => [n, recus[n] as number])) };
}
