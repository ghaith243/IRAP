/**
 * Simulation de contre-mesures sur un segment (F3.8, US-308). Module pur : on change des attributs sur une COPIE, puis
 * on relance le calcul des étoiles. Rien n'est enregistré, et aucun coût n'est calculé.
 */
import type { CodeAttribut } from './attributs';
import type { Resultats } from './etoiles';

type Attributs = Record<CodeAttribut, string>;

/** Chaque contre-mesure remplace la valeur d'un seul attribut. `utile` dit si elle apporte quelque chose au segment. */
export const CONTRE_MESURES = {
  glissiere: { libelle: 'Ajouter une glissière', attribut: 'glissiere', valeur: 'presente', utile: (a: Attributs) => a.glissiere === 'absente' },
  accotement: { libelle: 'Élargir l’accotement', attribut: 'accotement', valeur: 'large', utile: (a: Attributs) => a.accotement !== 'large' },
  terre_plein: { libelle: 'Créer un terre-plein central', attribut: 'separation', valeur: 'terre_plein', utile: (a: Attributs) => a.separation !== 'terre_plein' },
  marquage: { libelle: 'Refaire le marquage central', attribut: 'separation', valeur: 'marquage_visible', utile: (a: Attributs) => a.separation === 'marquage_efface' },
  giratoire: { libelle: 'Remplacer l’intersection par un giratoire', attribut: 'intersection', valeur: 'giratoire', utile: (a: Attributs) => a.intersection === 't_ou_x' },
  trottoir: { libelle: 'Construire un trottoir', attribut: 'trottoir', valeur: 'present', utile: (a: Attributs) => a.trottoir === 'absent' },
} as const;

export type CodeContreMesure = keyof typeof CONTRE_MESURES;
export const CODES_CONTRE_MESURES = Object.keys(CONTRE_MESURES) as CodeContreMesure[];

export const contreMesuresUtiles = (a: Attributs) => CODES_CONTRE_MESURES.filter((c) => CONTRE_MESURES[c].utile(a));

/** Renvoie une copie : les attributs reçus ne sont pas modifiés. Un terre-plein l'emporte sur un simple marquage. */
export function appliquerContreMesures(attributs: Attributs, mesures: readonly CodeContreMesure[]): Attributs {
  const copie = { ...attributs };
  for (const code of CODES_CONTRE_MESURES) {
    const m = CONTRE_MESURES[code];
    if (mesures.includes(code) && m.utile(copie)) copie[m.attribut] = m.valeur;
  }
  return copie;
}

/** Réponse de POST /segments/:id/simulate : les deux calculs sont faits avec les paramètres actuels. */
export interface Simulation {
  avant: Resultats;
  apres: Resultats;
}
