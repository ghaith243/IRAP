/**
 * Réponses du service IA : contrôle d'une prédiction, et proposition d'un segment à partir de ses photos (US-205).
 * Logique pure, sans base ni réseau : testée dans prediction.test.ts.
 */
import { CODES_ATTRIBUTS, estValeurAutorisee, type CodeAttribut } from '@irap/shared';

export interface Proposition {
  nom: CodeAttribut;
  valeur: string;
  confiance: number;
}

export interface PredictionLue {
  versionModele: string;
  propositions: Proposition[];
}

/** Le service a répondu, mais sa réponse est inutilisable : réessayer avec la même photo ne servirait à rien. */
export class PredictionInvalide extends Error {}

const estObjet = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * Lit la réponse de POST /predict (PredictionIA). Les 8 attributs doivent être là, avec une valeur de la liste du
 * cahier des charges (§3.2) et une confiance de 0 à 1 : une seule valeur hors liste fait refuser toute la réponse.
 */
export function lirePrediction(reponse: unknown): PredictionLue {
  if (!estObjet(reponse) || !estObjet(reponse.attributes)) throw new PredictionInvalide('Réponse du service IA illisible');
  if (typeof reponse.modelVersion !== 'string' || reponse.modelVersion === '') throw new PredictionInvalide('Version du modèle absente');
  const recus = reponse.attributes;
  const inconnu = Object.keys(recus).find((nom) => !(CODES_ATTRIBUTS as string[]).includes(nom));
  if (inconnu !== undefined) throw new PredictionInvalide(`Attribut inconnu : ${inconnu}`);

  const propositions = CODES_ATTRIBUTS.map((nom): Proposition => {
    const recu = recus[nom];
    if (!estObjet(recu)) throw new PredictionInvalide(`Attribut absent : ${nom}`);
    const { value, confidence } = recu;
    if (typeof value !== 'string' || !estValeurAutorisee(nom, value)) {
      throw new PredictionInvalide(`Valeur hors liste pour ${nom} : ${String(value)}`);
    }
    if (typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1)) {
      throw new PredictionInvalide(`Confiance hors de 0 à 1 pour ${nom}`);
    }
    return { nom, valeur: value, confiance: confidence };
  });
  return { versionModele: reponse.modelVersion, propositions };
}

/**
 * Proposition de l'IA pour un segment : un segment peut avoir plusieurs photos, mais n'a qu'une valeur par attribut.
 * On garde la valeur qui a la plus grande somme de confiances, divisée par le nombre de photos : des photos en
 * désaccord donnent donc une confiance basse, et le segment est contrôlé en priorité (F2.5). À égalité, la première photo.
 */
export function proposerPourSegment(photos: readonly (readonly Proposition[])[]): Proposition[] {
  const propositions: Proposition[] = [];
  for (const nom of CODES_ATTRIBUTS) {
    const votes = photos.flatMap((p) => p.filter((x) => x.nom === nom));
    if (votes.length === 0) continue;
    const sommes = new Map<string, number>();
    for (const v of votes) sommes.set(v.valeur, (sommes.get(v.valeur) ?? 0) + v.confiance);
    const [valeur, somme] = [...sommes].reduce((a, b) => (b[1] > a[1] + 1e-9 ? b : a));
    propositions.push({ nom, valeur, confiance: Math.round((somme / votes.length) * 1000) / 1000 });
  }
  return propositions;
}
