import { PARAMETRES_DEFAUT } from '@irap/shared';
import { Parametre } from '../models';

/** Clés des paramètres de collecte et de validation (définies dans packages/shared, créées par « npm run seed »). */
export const CLE_PRECISION_MAX = 'collecte.precision_gps_max_m';
export const CLE_HORS_ITINERAIRE = 'collecte.distance_hors_itineraire_m';
export const CLE_SEUIL_CONFIANCE = 'ia.seuil_confiance';

/** Lit un paramètre numérique. Il est créé avec sa valeur par défaut à la première lecture s'il n'existe pas. */
async function lireNombre(cle: typeof CLE_PRECISION_MAX | typeof CLE_HORS_ITINERAIRE | typeof CLE_SEUIL_CONFIANCE): Promise<number> {
  const defaut: number = PARAMETRES_DEFAUT[cle];
  let parametre = await Parametre.findOne({ cle }).lean();
  if (!parametre) {
    try {
      parametre = await Parametre.findOneAndUpdate(
        { cle },
        { $setOnInsert: { valeur: defaut } },
        { upsert: true, returnDocument: 'after' },
      ).lean();
    } catch (erreur) {
      // Deux premières requêtes en même temps : l'autre l'a créé, on le relit.
      if ((erreur as { code?: number }).code !== 11000) throw erreur;
      parametre = await Parametre.findOne({ cle }).lean();
    }
  }
  const valeur = Number(parametre?.valeur);
  return Number.isFinite(valeur) && valeur > 0 ? valeur : defaut;
}

/** Précision GPS maximale acceptée à la collecte (m). */
export const lirePrecisionMaxM = () => lireNombre(CLE_PRECISION_MAX);

/** Distance au tracé au-delà de laquelle une photo est « hors itinéraire » (m). */
export const lireDistanceHorsItineraireM = () => lireNombre(CLE_HORS_ITINERAIRE);

/** Confiance sous laquelle une proposition de l'IA est « à contrôler » (F2.5). */
export const lireSeuilConfiance = () => lireNombre(CLE_SEUIL_CONFIANCE);
