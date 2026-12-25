/** Validation des segments par un humain (F2.3, US-206) : l'IA propose, le valideur décide. */
import { CODES_ATTRIBUTS, type CodeAttribut, type Origine } from './attributs';
import type { CalculSegment } from './etoiles';
import type { PhotoCampagne } from './photos';

export const STATUTS_SEGMENT = ['a_valider', 'valide', 'rejete'] as const;
export type StatutSegment = (typeof STATUTS_SEGMENT)[number];

/** Un segment dans GET /campaigns/:id/segments. */
export interface ResumeSegment {
  id: string;
  numero: number;
  pkDebut: number;
  pkFin: number;
  statut: StatutSegment;
  /** Identifiants de ses photos, dans l'ordre de prise. */
  photos: string[];
  /** Confiance la plus basse des propositions de l'IA sur ses 8 attributs ; null si l'IA n'a rien proposé (US-208). */
  confianceMin: number | null;
}

/** US-213 : validable en groupe si l'IA propose les 8 attributs et qu'aucun n'est « à contrôler » (sous le seuil). */
export function validableEnGroupe(attributs: readonly AttributSegment[], seuil: number): boolean {
  return CODES_ATTRIBUTS.every((nom) => attributs.some((a) => a.nom === nom && a.valeurIA != null && (a.confiance == null || a.confiance >= seuil)));
}

/** Réponse de GET /campaigns/:id/segments/validables. */
export interface SegmentValidable {
  id: string;
  pkDebut: number;
  pkFin: number;
  photo: string;
  version: string;
}

/** Corps de POST /campaigns/:id/segments/validate : { segments: DemandeGroupee[] }. */
export interface DemandeGroupee {
  id: string;
  version: string;
}

export interface ResultatGroupe {
  valides: number;
  /** Modifiés entre-temps ou plus validables en groupe. */
  ignores: number;
}

/** Réponse de GET /campaigns/:id/segments : les segments qui ont une photo, dans l'ordre du parcours. */
export interface SegmentsCampagne {
  /** Sous cette confiance, la proposition de l'IA est « à contrôler » (paramètre ia.seuil_confiance). */
  seuilConfiance: number;
  segments: ResumeSegment[];
}

export interface AttributSegment {
  nom: CodeAttribut;
  /** Proposition de l'IA : jamais écrasée par la décision du valideur. */
  valeurIA: string | null;
  confiance: number | null;
  valeurFinale: string | null;
  origine: Origine | null;
}

/** Réponse de GET /segments/:id et de PUT /segments/:id/attributes. */
export interface SegmentDetail {
  id: string;
  campagne: string;
  numero: number;
  pkDebut: number;
  pkFin: number;
  vitesseMoyenneKmh: number | null;
  statut: StatutSegment;
  /** Les 8 attributs, toujours dans l'ordre de CODES_ATTRIBUTS. */
  attributs: AttributSegment[];
  photos: Pick<PhotoCampagne, 'id' | 'pk' | 'prisLe' | 'capDeg' | 'vitesseKmh'>[];
  /** Dernière décision, null si personne n'a encore contrôlé ce segment. */
  controle: { par: string; le: string } | null;
  /** Scores et étoiles ; null tant que le segment est incomplet (US-301, US-302). */
  calcul: CalculSegment | null;
  /** La photo a été déclarée inutilisable : les 8 attributs ont été saisis à la main (US-209). */
  photoInutilisable: boolean;
  /** Les segments photographiés les plus proches, avant et après, pour aider à la saisie à la main (US-209). */
  voisins: { numero: number; pkDebut: number; pkFin: number; photo: string }[];
  /** À renvoyer avec la décision : elle est refusée si le segment a changé entre-temps. */
  version: string;
}

/** Corps de PUT /segments/:id/attributes. */
export type CorpsDecision = {
  version: string;
  /** Temps passé sur l'écran, de l'affichage à la décision (F2.8). */
  dureeS?: number;
} & ({ decision: 'valider'; attributs: Record<CodeAttribut, string>; photoInutilisable?: boolean } | { decision: 'rejeter' });

/** D'où vient une valeur choisie par le valideur, d'après ce que l'IA proposait (F2.4). */
export function origineDecision(valeurIA: string | null, valeurFinale: string): Origine {
  if (valeurIA === null) return 'manuelle';
  return valeurIA === valeurFinale ? 'validee' : 'corrigee';
}

/** Remet les attributs lus en base dans l'ordre du cahier des charges, en complétant ceux qui manquent. */
export function completerAttributs(lus: readonly (Partial<AttributSegment> & { nom: string })[]): AttributSegment[] {
  return CODES_ATTRIBUTS.map((nom) => {
    const a = lus.find((x) => x.nom === nom);
    return {
      nom,
      valeurIA: a?.valeurIA ?? null,
      confiance: a?.confiance ?? null,
      valeurFinale: a?.valeurFinale ?? null,
      origine: a?.origine ?? null,
    };
  });
}

/**
 * Ordre « À contrôler d'abord » (US-208) : les segments où l'IA hésite le plus en premier. Un segment sans proposition
 * de l'IA (tout à saisir à la main) vient avant tous les autres ; à confiance égale, l'ordre du parcours.
 * L'ordre ne dépend pas du statut : un segment validé garde sa place, la navigation saute simplement par-dessus.
 */
export function ordreIncertitude<S extends Pick<ResumeSegment, 'confianceMin'>>(segments: readonly S[]): S[] {
  const cle = (s: S) => s.confianceMin ?? -1;
  return segments.map((s, i) => ({ s, i })).sort((a, b) => cle(a.s) - cle(b.s) || a.i - b.i).map((x) => x.s);
}