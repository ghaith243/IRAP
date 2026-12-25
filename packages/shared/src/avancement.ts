/** Kilomètres photographiés, validés et restant à valider (F3.10, US-310). Module pur, sans base de données. */

export interface SegmentAvancement {
  /** Même clé = même morceau de route : il n'est alors compté qu'une fois. */
  cle: string;
  km: number;
  photographie: boolean;
  valide: boolean;
}

export interface Kilometres {
  photographies: number;
  valides: number;
  /** Photographiés mais pas encore validés (à valider ou rejetés). */
  restants: number;
}

/** Réponse de GET /campaigns/:id/progress. */
export interface AvancementKm {
  campagne: Kilometres;
  /** Toutes les campagnes de la route, chaque sens à part. */
  route: Kilometres;
}

export function compterKilometres(segments: readonly SegmentAvancement[]): Kilometres {
  const uniques = new Map<string, SegmentAvancement>();
  for (const s of segments) {
    const vu = uniques.get(s.cle);
    uniques.set(s.cle, { ...s, photographie: s.photographie || vu?.photographie === true, valide: s.valide || vu?.valide === true });
  }
  const km = (garder: (s: SegmentAvancement) => boolean) => Math.round([...uniques.values()].filter(garder).reduce((t, s) => t + s.km, 0) * 1000) / 1000;
  return { photographies: km((s) => s.photographie), valides: km((s) => s.valide), restants: km((s) => s.photographie && !s.valide) };
}

/** Part du travail de validation faite, entre 0 et 1. */
export const partValidee = (k: Kilometres): number => (k.valides + k.restants === 0 ? 0 : k.valides / (k.valides + k.restants));
