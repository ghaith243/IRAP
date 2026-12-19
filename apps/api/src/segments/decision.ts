/** Contrôle du corps de PUT /segments/:id/attributes, sans base de données (US-206). */
import { ATTRIBUTS, CODES_ATTRIBUTS, estValeurAutorisee, type CodeAttribut, type CorpsDecision } from '@irap/shared';

export type Champs = Record<string, string>;

/** Valider demande les 8 attributs, chacun avec une valeur de sa liste : un segment validé est toujours complet. */
export function lireDecision(corps: unknown): { decision: CorpsDecision } | { champs: Champs } {
  const c = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>;
  const champs: Champs = {};
  if (typeof c.version !== 'string' || Number.isNaN(Date.parse(c.version))) champs.version = 'La version lue du segment est attendue';
  if (c.dureeS !== undefined && !(typeof c.dureeS === 'number' && Number.isFinite(c.dureeS) && c.dureeS >= 0)) {
    champs.dureeS = 'La durée est un nombre de secondes positif';
  }
  const commun = { version: c.version as string, ...(c.dureeS === undefined ? {} : { dureeS: c.dureeS as number }) };

  if (c.decision === 'rejeter') return Object.keys(champs).length > 0 ? { champs } : { decision: { ...commun, decision: 'rejeter' } };
  if (c.decision !== 'valider') return { champs: { ...champs, decision: 'Une décision parmi : valider, rejeter' } };

  const recus = (c.attributs && typeof c.attributs === 'object' ? c.attributs : {}) as Record<string, unknown>;
  for (const nom of Object.keys(recus)) if (!(CODES_ATTRIBUTS as string[]).includes(nom)) champs[nom] = 'Attribut inconnu';
  for (const nom of CODES_ATTRIBUTS) {
    const valeur = recus[nom];
    if (typeof valeur !== 'string' || !estValeurAutorisee(nom, valeur)) {
      champs[nom] = `${ATTRIBUTS[nom].libelle} : une valeur parmi ${ATTRIBUTS[nom].valeurs.join(', ')}`;
    }
  }
  if (Object.keys(champs).length > 0) return { champs };
  return { decision: { ...commun, decision: 'valider', attributs: recus as Record<CodeAttribut, string> } };
}
