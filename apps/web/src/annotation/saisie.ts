/** Saisie au clavier des 8 attributs d'une image, sans React (IA-201). */
import { ATTRIBUTS, CODES_ATTRIBUTS, type CodeAttribut } from '@irap/shared';
import type { Choix } from '../validation/controle';

export interface Saisie {
  choix: Choix;
  /** Attribut surligné : celui que les touches 1 à 3 remplissent. */
  actif: CodeAttribut;
}

export const SAISIE_VIDE: Saisie = { choix: {}, actif: CODES_ATTRIBUTS[0]! };

/** Choisit une valeur, puis passe au prochain attribut encore vide ; reste en place quand tout est rempli. */
export function choisir({ choix }: Saisie, nom: CodeAttribut, valeur: string): Saisie {
  const nouveau = { ...choix, [nom]: valeur };
  const i = CODES_ATTRIBUTS.indexOf(nom);
  const ordre = [...CODES_ATTRIBUTS.slice(i + 1), ...CODES_ATTRIBUTS.slice(0, i)];
  return { choix: nouveau, actif: ordre.find((n) => nouveau[n] === undefined) ?? nom };
}

export type ActionSaisie = { type: 'saisie'; saisie: Saisie } | { type: 'enregistrer' | 'reprendre' | 'precedente' };

export function actionSaisie(
  t: { key: string; repeat: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean },
  saisie: Saisie,
): ActionSaisie | null {
  if (t.repeat || t.ctrlKey || t.altKey || t.metaKey) return null;
  const touche = t.key.toLowerCase();
  if (touche === 'v') return { type: 'enregistrer' };
  if (touche === 'r') return { type: 'reprendre' };
  if (t.key === 'ArrowLeft') return { type: 'precedente' };
  if (t.key === 'ArrowDown' || t.key === 'ArrowUp') {
    const i = CODES_ATTRIBUTS.indexOf(saisie.actif) + (t.key === 'ArrowDown' ? 1 : -1);
    return { type: 'saisie', saisie: { ...saisie, actif: CODES_ATTRIBUTS[i] ?? saisie.actif } };
  }
  const valeur = /^[1-9]$/.test(t.key) ? ATTRIBUTS[saisie.actif].valeurs[Number(t.key) - 1] : undefined;
  return valeur === undefined ? null : { type: 'saisie', saisie: choisir(saisie, saisie.actif, valeur) };
}
