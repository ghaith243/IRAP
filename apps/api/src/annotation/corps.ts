/** Contrôle du corps de PUT /annotation/images/:id, sans base de données (IA-201). */
import type { CorpsAnnotation } from '@irap/shared';
import { lireAttributs, lireDuree, type Champs } from '../segments/decision';

export function lireAnnotation(corps: unknown): { annotation: CorpsAnnotation } | { champs: Champs } {
  const c = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>;
  if (c.decision === 'ecarter') return { annotation: { decision: 'ecarter' } };
  if (c.decision !== 'annoter') return { champs: { decision: 'Une décision parmi : annoter, ecarter' } };
  const champs: Champs = {};
  const duree = lireDuree(c.dureeS, champs);
  const attributs = lireAttributs(c.attributs, champs);
  return Object.keys(champs).length > 0 ? { champs } : { annotation: { decision: 'annoter', attributs, ...duree, ...(c.preAnnotee === true ? { preAnnotee: true } : {}) } };
}