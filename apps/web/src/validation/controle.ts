/** Règles de l'écran de validation, sans React (US-206). */
import { CODES_ATTRIBUTS, origineDecision, type AttributSegment, type CodeAttribut, type ResumeSegment } from '@irap/shared';

/** Valeur choisie dans chaque menu ; absente : rien n'est encore choisi. */
export type Choix = Partial<Record<CodeAttribut, string>>;

/** À l'ouverture : la valeur finale si le segment est validé, sinon la proposition de l'IA. */
export function choixInitial(attributs: readonly AttributSegment[]): Choix {
  const choix: Choix = {};
  for (const a of attributs) {
    const valeur = a.valeurFinale ?? a.valeurIA;
    if (valeur !== null) choix[a.nom] = valeur;
  }
  return choix;
}

export const estComplet = (choix: Choix): choix is Record<CodeAttribut, string> => CODES_ATTRIBUTS.every((nom) => choix[nom] !== undefined);

export const confianceFaible = (a: AttributSegment, seuil: number) => a.confiance !== null && a.confiance < seuil;

export type Badge = 'a_saisir' | 'a_controler' | 'ia' | 'valide' | 'corrige' | 'manuel';

export const LIBELLE_BADGE: Record<Badge, string> = {
  a_saisir: 'À saisir',
  a_controler: 'À contrôler',
  ia: 'IA',
  valide: 'Validé',
  corrige: 'Corrigé',
  manuel: 'Manuel',
};

/** D'où vient la valeur affichée. « Validé » seulement quand un valideur l'a déjà enregistrée. */
export function badge(a: AttributSegment, valeur: string | undefined, seuil: number, inutilisable = false): Badge {
  if (valeur === undefined) return 'a_saisir';
  if (inutilisable) return 'manuel';
  const origine = origineDecision(a.valeurIA, valeur);
  if (origine === 'manuelle') return 'manuel';
  if (origine === 'corrigee') return 'corrige';
  if (a.valeurFinale === valeur) return 'valide';
  return confianceFaible(a, seuil) ? 'a_controler' : 'ia';
}

/** Prochain segment à contrôler après celui-ci, en reprenant au début de la route ; null s'il n'en reste pas. */
export function prochainAControler(segments: readonly ResumeSegment[], apres: number): number | null {
  for (let pas = 1; pas <= segments.length; pas++) {
    const i = (apres + pas) % segments.length;
    if (segments[i]!.statut === 'a_valider') return i;
  }
  return null;
}

/** Badge de l'origine enregistrée, pour la fiche du segment (US-207) ; null tant que rien n'est décidé. */
export function badgeEnregistre(a: AttributSegment): Badge | null {
  if (a.valeurFinale === null || a.origine === null) return null;
  return ({ ia: 'ia', validee: 'valide', corrigee: 'corrige', manuelle: 'manuel' } as const)[a.origine];
}

/** « 5 validées · 1 corrigée · 2 saisies à la main » : à quel point le résultat dépend de l'IA (US-207). */
export function resumeOrigines(attributs: readonly AttributSegment[]): string {
  const libelles = [
    ['validee', 'validée', 'validées'],
    ['corrigee', 'corrigée', 'corrigées'],
    ['manuelle', 'saisie à la main', 'saisies à la main'],
    ['ia', 'de l’IA sans contrôle', 'de l’IA sans contrôle'],
  ] as const;
  return libelles
    .map(([origine, un, plusieurs]) => {
      const n = attributs.filter((a) => a.valeurFinale !== null && a.origine === origine).length;
      return n === 0 ? null : `${n} ${n > 1 ? plusieurs : un}`;
    })
    .filter(Boolean)
    .join(' · ');
}

export type Action = { type: 'valider' } | { type: 'menu'; nom: CodeAttribut } | { type: 'aller'; pas: 1 | -1 };

interface Touche {
  key: string;
  repeat: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/**
 * V valide, 1 à 8 va au menu d'un attribut, les flèches changent de segment. Dans un menu ouvert ou sélectionné, les
 * chiffres et les flèches servent à choisir une valeur : seul V y reste actif. Une touche gardée enfoncée ne valide pas
 * les segments à la chaîne.
 */
export function actionClavier(t: Touche, dansUnMenu: boolean): Action | null {
  if (t.repeat || t.ctrlKey || t.altKey || t.metaKey) return null;
  if (t.key.toLowerCase() === 'v') return { type: 'valider' };
  if (dansUnMenu) return null;
  if (t.key === 'ArrowRight') return { type: 'aller', pas: 1 };
  if (t.key === 'ArrowLeft') return { type: 'aller', pas: -1 };
  const nom = /^[1-8]$/.test(t.key) ? CODES_ATTRIBUTS[Number(t.key) - 1] : undefined;
  return nom ? { type: 'menu', nom } : null;
}