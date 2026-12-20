/** Accidents : saisie et import CSV contrôlé ligne par ligne (F4.1 et F4.2, US-401 et US-402). */
import type { Gravite, Usager } from './domaine';

export const LIBELLES_GRAVITE: Record<Gravite, string> = {
  deces: 'Décès',
  blessure_grave: 'Blessure grave',
  blessure_legere: 'Blessure légère',
};

export const LIBELLES_USAGER: Record<Usager, string> = {
  vehicule: 'Véhicule',
  motocycliste: 'Motocycliste',
  pieton: 'Piéton',
  cycliste: 'Cycliste',
};

/** 'fictif' : données de démonstration, toujours signalées comme telles à l'écran. */
export const SOURCES_ACCIDENT = ['saisie', 'import', 'fictif'] as const;
export type SourceAccident = (typeof SOURCES_ACCIDENT)[number];

/** Colonnes du fichier CSV. L'ordre est libre ; les accents et les majuscules ne comptent pas. */
export const COLONNES_ACCIDENTS = ['date', 'route', 'pk', 'gravite', 'usager'] as const;
export type ColonneAccident = (typeof COLONNES_ACCIDENTS)[number];

/** L'API refuse les requêtes de plus de 1 Mo : ce seuil laisse la place à l'enveloppe JSON. */
export const TAILLE_MAX_CSV = 800_000;

/** Corps de POST /accidents. */
export interface CorpsAccident {
  /** Identifiant de la route. */
  route: string;
  /** « 2026-12-20 ». */
  date: string;
  /** Tel que tapé : « 12,4 » ou « 12.4 ». */
  pk: string;
  gravite: Gravite | '';
  usager: Usager | '';
}

export interface AccidentLu {
  id: string;
  route: { id: string; nom: string };
  /** « 2026-12-20 » : un jour, sans heure ni fuseau. */
  date: string;
  pk: number;
  gravite: Gravite;
  usager: Usager;
  source: SourceAccident;
}

/** Réponse de GET /accidents : les plus récents d'abord, `total` compte aussi ceux qui ne sont pas renvoyés. */
export interface ListeAccidents {
  total: number;
  accidents: AccidentLu[];
}

/** Corps de POST /accidents/import. */
export interface CorpsImport {
  /** Le contenu du fichier. */
  csv: string;
  fictif?: boolean;
}

/** Réponse de POST /accidents/import, et de ?dryRun=true (contrôle sans rien écrire). */
export interface RapportImport {
  /** Lignes de données, sans les titres ni les lignes vides. */
  total: number;
  valides: number;
  /** `ligne` : numéro dans le fichier, la ligne 1 étant celle des titres (comme dans Excel). */
  erreurs: { ligne: number; motifs: string[] }[];
  /** null pour un contrôle seul. */
  importes: number | null;
}

/** Modèle à télécharger. Sa route n'existe pas : importé tel quel, rien n'entre dans la base. */
export const MODELE_CSV_ACCIDENTS = [
  COLONNES_ACCIDENTS.join(';'),
  '15/03/2024;NOM DE LA ROUTE;12,4;blessure_grave;motocycliste',
  '02/08/2025;NOM DE LA ROUTE;3;deces;pieton',
  '',
].join('\r\n');
