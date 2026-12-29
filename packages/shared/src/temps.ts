/** Temps gagné grâce à l'IA (F2.8, US-212). Module pur, sans base de données. */

/** Au-delà de 5 minutes, c'est une pause : la mesure est écartée. */
export const DUREE_MAX_S = 300;

export interface ResumeDurees {
  nombre: number;
  moyenneS: number | null;
  medianeS: number | null;
}

/** Réponse de GET /campaigns/:id/temps. */
export interface TempsCampagne {
  /** Segments de la campagne contrôlés avec les propositions de l'IA. */
  avecIa: ResumeDurees;
  /** Codage à la main, mesuré en mode annotation sans pré-remplissage (toutes campagnes). */
  aLaMain: ResumeDurees;
  /** Négatif si l'IA a fait perdre du temps ; null tant qu'il manque l'une des deux mesures. */
  heuresGagnees: number | null;
}

export function resumerDurees(durees: readonly number[]): ResumeDurees {
  const d = durees.filter((x) => x > 0 && x <= DUREE_MAX_S).sort((a, b) => a - b);
  if (d.length === 0) return { nombre: 0, moyenneS: null, medianeS: null };
  const milieu = Math.floor(d.length / 2);
  return {
    nombre: d.length,
    moyenneS: d.reduce((somme, x) => somme + x, 0) / d.length,
    medianeS: d.length % 2 === 1 ? d[milieu]! : (d[milieu - 1]! + d[milieu]!) / 2,
  };
}

export function comparerTemps(avecIa: readonly number[], aLaMain: readonly number[]): TempsCampagne {
  const ia = resumerDurees(avecIa);
  const main = resumerDurees(aLaMain);
  const heuresGagnees = ia.moyenneS === null || main.moyenneS === null ? null : ((main.moyenneS - ia.moyenneS) * ia.nombre) / 3600;
  return { avecIa: ia, aLaMain: main, heuresGagnees };
}
