import { PARAMETRES_DEFAUT } from '@irap/shared';
import { Parametre } from '../models';

/** Clé existante du paramètre de précision GPS (définie dans packages/shared, créée par « npm run seed »). */
export const CLE_PRECISION_MAX = 'collecte.precision_gps_max_m';
const DEFAUT_M: number = PARAMETRES_DEFAUT[CLE_PRECISION_MAX];

/** Précision GPS maximale (m). Le paramètre est créé à la première lecture s'il n'existe pas. */
export async function lirePrecisionMaxM(): Promise<number> {
  let parametre = await Parametre.findOne({ cle: CLE_PRECISION_MAX }).lean();
  if (!parametre) {
    try {
      parametre = await Parametre.findOneAndUpdate(
        { cle: CLE_PRECISION_MAX },
        { $setOnInsert: { valeur: DEFAUT_M } },
        { upsert: true, returnDocument: 'after' },
      ).lean();
    } catch (erreur) {
      // Deux premières requêtes en même temps : l'autre l'a créé, on le relit.
      if ((erreur as { code?: number }).code !== 11000) throw erreur;
      parametre = await Parametre.findOne({ cle: CLE_PRECISION_MAX }).lean();
    }
  }
  const valeur = Number(parametre?.valeur);
  return Number.isFinite(valeur) && valeur > 0 ? valeur : DEFAUT_M;
}
