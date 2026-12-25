/** Kilomètres d'une campagne et de sa route (US-310). Lecture seule. */
import { compterKilometres, type AvancementKm, type SegmentAvancement } from '@irap/shared';
import type { Types } from 'mongoose';
import { Campaign, Photo, Segment } from '../models';

export async function lireAvancementKm(id: Types.ObjectId): Promise<AvancementKm | null> {
  const campagne = await Campaign.findById(id).select('route').lean();
  if (!campagne) return null;
  const campagnes = await Campaign.find({ route: campagne.route }).select('sens').lean();
  const sens = new Map(campagnes.map((c) => [String(c._id), c.sens]));
  const ids = campagnes.map((c) => c._id);
  const [segments, photographies] = await Promise.all([
    Segment.find({ campagne: { $in: ids } }).select('campagne pkDebut pkFin statut').lean(),
    Photo.distinct('segment', { campagne: { $in: ids }, segment: { $ne: null } }),
  ]);
  const avecPhoto = new Set(photographies.map(String));
  const lire = (s: (typeof segments)[number]): SegmentAvancement => ({
    cle: `${sens.get(String(s.campagne))}:${s.pkDebut}`,
    km: s.pkFin - s.pkDebut,
    photographie: avecPhoto.has(String(s._id)),
    valide: s.statut === 'valide',
  });
  return {
    campagne: compterKilometres(segments.filter((s) => String(s.campagne) === String(id)).map(lire)),
    route: compterKilometres(segments.map(lire)),
  };
}
