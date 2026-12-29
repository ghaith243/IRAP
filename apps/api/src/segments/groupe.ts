/** Validation de plusieurs segments d'un coup, seulement quand aucun attribut n'est « à contrôler » (F2.9, US-213). */
import { CODES_ATTRIBUTS, validableEnGroupe, type AttributSegment, type CodeAttribut, type DemandeGroupee, type ResultatGroupe, type SegmentValidable, type Sens } from '@irap/shared';
import type { Types } from 'mongoose';
import { lireSeuilConfiance } from '../campagnes/reglages';
import { Photo, Segment } from '../models';
import { enregistrerDecision } from './segments';

export async function listerValidables(campagne: Types.ObjectId, sens: Sens): Promise<SegmentValidable[]> {
  const seuil = await lireSeuilConfiance();
  const segments = await Segment.find({ campagne, statut: 'a_valider' })
    .sort({ numero: sens === 'aller' ? 1 : -1 })
    .select('pkDebut pkFin attributs updatedAt')
    .lean();
  const lus = await Promise.all(
    segments
      .filter((s) => validableEnGroupe(s.attributs as AttributSegment[], seuil))
      .map(async (s) => {
        // Sans photo, le valideur n'a rien à vérifier : le segment n'est pas proposé.
        const photo = await Photo.findOne({ campagne, segment: s._id }).sort({ prisLe: 1 }).select('_id').lean();
        return photo ? { id: String(s._id), pkDebut: s.pkDebut, pkFin: s.pkFin, photo: String(photo._id), version: s.updatedAt.toISOString() } : null;
      }),
  );
  return lus.filter((s) => s !== null);
}

/** Chaque segment est revérifié ici : s'il a changé ou n'est plus validable, il est ignoré, jamais validé à l'aveugle. */
export async function validerGroupe(campagne: Types.ObjectId, sens: Sens, demandes: DemandeGroupee[], auteur: Types.ObjectId): Promise<ResultatGroupe> {
  const validables = new Map((await listerValidables(campagne, sens)).map((s) => [s.id, s.version]));
  let valides = 0;
  for (const { id, version } of demandes) {
    if (validables.get(id) !== version) continue;
    const s = await Segment.findById(id).select('attributs').lean();
    if (!s) continue;
    const propositions = new Map((s.attributs as AttributSegment[]).map((a) => [a.nom, a.valeurIA]));
    const attributs = Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, propositions.get(nom)!])) as Record<CodeAttribut, string>;
    // Pas de durée : le segment n'a pas été chronométré un par un (US-212 ne le compte pas).
    if (await enregistrerDecision(s._id, { decision: 'valider', version, attributs }, auteur)) valides++;
  }
  return { valides, ignores: demandes.length - valides };
}
