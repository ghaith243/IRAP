/** Annotation à la main des images d'entraînement de l'IA (F2.10, IA-201). */
import { CODES_ATTRIBUTS, type CodeAttribut } from './attributs';

export const STATUTS_ANNOTATION = ['a_annoter', 'annotee', 'ecartee'] as const;
export type StatutAnnotation = (typeof STATUTS_ANNOTATION)[number];

export type ValeursAttributs = Record<CodeAttribut, string>;

/** Une image à annoter. Aucune proposition de l'IA : elle influencerait l'annotateur. */
export interface ImageAnnotation {
  id: string;
  fichier: string;
  /** Vidéo d'origine : les images d'un même trajet iront toutes dans le même jeu (IA-207). */
  trajet: string;
  statut: StatutAnnotation;
  /** null tant que l'image n'est pas annotée. */
  attributs: ValeursAttributs | null;
  /** IA-206 : seulement si l'annotateur a demandé le pré-remplissage. */
  propositions?: Partial<ValeursAttributs>;
}

export interface AvancementAnnotation {
  total: number;
  annotees: number;
  ecartees: number;
}

/** Réponse de GET /annotation/next ; image null quand il n'y a plus rien à annoter. */
export interface ProchaineImage {
  image: ImageAnnotation | null;
  avancement: AvancementAnnotation;
}

/** Corps de PUT /annotation/images/:id. Une image écartée (illisible, pas une route) n'est pas exportée. */
export type CorpsAnnotation = { decision: 'annoter'; attributs: ValeursAttributs; dureeS?: number; preAnnotee?: boolean } | { decision: 'ecarter' };

/** « rn1_matin_00012.jpg » → « rn1_matin » : nom donné par ml/extraire_images.py. */
export const trajetDe = (fichier: string) => fichier.replace(/\.[^.]+$/, '').replace(/_\d+$/, '');

const champCsv = (texte: string) => (/[",\r\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte);

/** Nom de l'image puis les 8 attributs, une ligne par image : le format lu par l'entraînement (IA-203). */
export function csvAnnotations(lignes: readonly { fichier: string; attributs: ValeursAttributs }[]): string {
  const entete = ['fichier', ...CODES_ATTRIBUTS];
  return [entete, ...lignes.map((l) => [l.fichier, ...CODES_ATTRIBUTS.map((nom) => l.attributs[nom])])]
    .map((champs) => `${champs.map(champCsv).join(',')}\n`)
    .join('');
}