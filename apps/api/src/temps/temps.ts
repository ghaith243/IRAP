/** Lit les durées déjà enregistrées (contrôle : US-206, annotation : IA-201) pour US-212. Lecture seule. */
import { DUREE_MAX_S, comparerTemps, type TempsCampagne } from '@irap/shared';
import type { Types } from 'mongoose';
import { ImageEntrainement, Segment } from '../models';

export async function lireTemps(campagne: Types.ObjectId): Promise<TempsCampagne> {
  const mesuree = { $gt: 0, $lte: DUREE_MAX_S };
  const [segments, images] = await Promise.all([
    // Une photo inutilisable, ou aucune proposition : le segment n'a pas été codé avec l'IA.
    Segment.find({ campagne, statut: 'valide', dureeControleS: mesuree, photoInutilisable: { $ne: true }, attributs: { $elemMatch: { valeurIA: { $ne: null } } } })
      .select('dureeControleS')
      .lean(),
    // Une image pré-remplie (IA-206) n'est pas du codage à la main.
    ImageEntrainement.find({ statut: 'annotee', preAnnotee: { $ne: true }, dureeS: mesuree }).select('dureeS').lean(),
  ]);
  return comparerTemps(
    segments.map((s) => s.dureeControleS!),
    images.map((i) => i.dureeS!),
  );
}
