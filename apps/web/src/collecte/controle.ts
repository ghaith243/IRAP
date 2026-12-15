/** Liste de contrôle avant de démarrer la collecte (US-106) : logique pure, testée dans controle.test.ts. */

export interface EntreesControle {
  /** Case « téléphone fixé » cochée par le collecteur. */
  fixe: boolean;
  /** Dernière précision GPS reçue, en mètres (null : pas encore de position). */
  precisionM: number | null;
  precisionMaxM: number;
  /** Téléphone branché : lu par l'API Battery, sinon case cochée par le collecteur. */
  branche: boolean;
}

/** GPS « précis » : une position est arrivée et sa précision est au moins celle demandée. */
export function gpsPrecis(precisionM: number | null, precisionMaxM: number): boolean {
  return precisionM !== null && Number.isFinite(precisionM) && precisionM <= precisionMaxM;
}

/** Démarrer n'est permis que si les trois points sont cochés. */
export function toutEstPret(e: EntreesControle): boolean {
  return e.fixe && e.branche && gpsPrecis(e.precisionM, e.precisionMaxM);
}
