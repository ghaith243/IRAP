/**
 * Les 8 attributs du cahier des charges (§3.2) et leurs valeurs autorisées.
 * Ces codes forment le contrat commun du web, de l'API et du service IA
 * (services/ia/app/attributs.py doit garder exactement les mêmes valeurs ;
 * un test Python le vérifie).
 */
export const ATTRIBUTS = {
  glissiere: {
    libelle: 'Glissière de sécurité',
    valeurs: ['presente', 'absente'],
  },
  obstacle: {
    libelle: 'Obstacle au bord de la route',
    valeurs: ['aucun', 'ge_5m', 'lt_5m'],
  },
  accotement: {
    libelle: 'Accotement',
    valeurs: ['large', 'etroit', 'absent'],
  },
  separation: {
    libelle: 'Séparation des deux sens',
    valeurs: ['terre_plein', 'marquage_visible', 'marquage_efface'],
  },
  intersection: {
    libelle: 'Intersection',
    valeurs: ['aucune', 'giratoire', 't_ou_x'],
  },
  trottoir: {
    libelle: 'Trottoir',
    valeurs: ['present', 'absent'],
  },
  pietons_cyclistes: {
    libelle: 'Piétons ou cyclistes visibles',
    valeurs: ['oui', 'non'],
  },
  voies: {
    libelle: 'Nombre de voies',
    valeurs: ['1', '2_plus'],
  },
} as const;

export type CodeAttribut = keyof typeof ATTRIBUTS;
export type ValeurAttribut<C extends CodeAttribut = CodeAttribut> = (typeof ATTRIBUTS)[C]['valeurs'][number];

export const CODES_ATTRIBUTS = Object.keys(ATTRIBUTS) as CodeAttribut[];

/** Libellés affichés à l'écran pour chaque valeur. */
export const LIBELLES_VALEURS: Record<string, string> = {
  presente: 'Présente',
  absente: 'Absente',
  aucun: 'Aucun',
  ge_5m: 'À 5 m ou plus',
  lt_5m: 'À moins de 5 m',
  large: 'Large',
  etroit: 'Étroit',
  absent: 'Absent',
  terre_plein: 'Terre-plein central',
  marquage_visible: 'Marquage visible',
  marquage_efface: 'Marquage effacé ou absent',
  aucune: 'Aucune',
  giratoire: 'Giratoire',
  t_ou_x: 'En T ou en X',
  present: 'Présent',
  oui: 'Oui',
  non: 'Non',
  '1': '1',
  '2_plus': '2 ou plus',
};

export function estValeurAutorisee(code: string, valeur: string): boolean {
  if (!(code in ATTRIBUTS)) return false;
  const valeurs: readonly string[] = ATTRIBUTS[code as CodeAttribut].valeurs;
  return valeurs.includes(valeur);
}

/** D'où vient la valeur finale d'un attribut (F2.4). */
export const ORIGINES = ['ia', 'validee', 'corrigee', 'manuelle'] as const;
export type Origine = (typeof ORIGINES)[number];

/** Réponse du service IA (POST /predict), identique pour le service simulé et le vrai modèle. */
export interface PredictionIA {
  modelVersion: string;
  attributes: Record<CodeAttribut, { value: string; confidence: number }>;
}
