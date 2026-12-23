/** Contrôle du corps de PUT /segments/:id/attributes, sans base de données (US-206). */
import { ATTRIBUTS, CODES_ATTRIBUTS, estValeurAutorisee, type CodeAttribut, type CorpsDecision } from '@irap/shared';

export type Champs = Record<string, string>;

/** Durée facultative, en secondes. Ajoute l'erreur à `champs` si elle n'est pas valable. */
export function lireDuree(duree: unknown, champs: Champs): { dureeS?: number } {
  if (duree === undefined) return {};
  if (typeof duree === 'number' && Number.isFinite(duree) && duree >= 0) return { dureeS: duree };
  champs.dureeS = 'La durée est un nombre de secondes positif';
  return {};
}

/** Les 8 attributs, chacun avec une valeur de sa liste. Ajoute à `champs` ceux qui manquent, sont inconnus ou hors liste. */
export function lireAttributs(attributs: unknown, champs: Champs): Record<CodeAttribut, string> {
  const recus = (attributs && typeof attributs === 'object' ? attributs : {}) as Record<string, unknown>;
  for (const nom of Object.keys(recus)) if (!(CODES_ATTRIBUTS as string[]).includes(nom)) champs[nom] = 'Attribut inconnu';
  for (const nom of CODES_ATTRIBUTS) {
    const valeur = recus[nom];
    if (typeof valeur !== 'string' || !estValeurAutorisee(nom, valeur)) {
      champs[nom] = `${ATTRIBUTS[nom].libelle} : une valeur parmi ${ATTRIBUTS[nom].valeurs.join(', ')}`;
    }
  }
  return recus as Record<CodeAttribut, string>;
}

/** Valider demande les 8 attributs : un segment validé est toujours complet. */
export function lireDecision(corps: unknown): { decision: CorpsDecision } | { champs: Champs } {
  const c = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>;
  const champs: Champs = {};
  if (typeof c.version !== 'string' || Number.isNaN(Date.parse(c.version))) champs.version = 'La version lue du segment est attendue';
  const commun = { version: c.version as string, ...lireDuree(c.dureeS, champs) };

  if (c.decision === 'rejeter') return Object.keys(champs).length > 0 ? { champs } : { decision: { ...commun, decision: 'rejeter' } };
  if (c.decision !== 'valider') return { champs: { ...champs, decision: 'Une décision parmi : valider, rejeter' } };
  const attributs = lireAttributs(c.attributs, champs);
  if (c.photoInutilisable !== undefined && typeof c.photoInutilisable !== 'boolean') champs.photoInutilisable = 'Oui ou non attendu (true ou false)';
  if (Object.keys(champs).length > 0) return { champs };
  return { decision: { ...commun, decision: 'valider', attributs, ...(c.photoInutilisable === true ? { photoInutilisable: true } : {}) } };
}