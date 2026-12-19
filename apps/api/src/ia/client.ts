/** Appel du service IA : POST /predict, une image à la fois. Seule l'API l'appelle, jamais le navigateur. */
import { PredictionInvalide, lirePrediction, type PredictionLue } from './prediction';

const DELAI_REPONSE_MS = 30_000;

/** Le service IA n'est pas joignable : aucune photo n'est en cause, on réessaiera plus tard. */
export class ServiceIAInjoignable extends Error {}

export type AnalyserImage = (image: Buffer) => Promise<PredictionLue>;

export function clientIA(iaUrl: string): AnalyserImage {
  return async (image) => {
    const corps = new FormData();
    corps.append('image', new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), 'image.jpg');
    let reponse: Response;
    try {
      reponse = await fetch(`${iaUrl}/predict`, { method: 'POST', body: corps, signal: AbortSignal.timeout(DELAI_REPONSE_MS) });
    } catch (erreur) {
      // Trop lent : c'est peut-être cette photo. Connexion refusée : c'est le service.
      if ((erreur as Error).name === 'TimeoutError') throw new Error('Le service IA n’a pas répondu à temps', { cause: erreur });
      throw new ServiceIAInjoignable('Service IA injoignable', { cause: erreur });
    }
    if (reponse.status >= 400 && reponse.status < 500) throw new PredictionInvalide(`Photo refusée par le service IA (${reponse.status})`);
    if (!reponse.ok) throw new Error(`Erreur du service IA (${reponse.status})`);
    return lirePrediction(await reponse.json().catch(() => null));
  };
}
