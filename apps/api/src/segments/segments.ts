/** Lecture des segments à contrôler et enregistrement de la décision du valideur (US-206). */
import {
  completerAttributs,
  origineDecision,
  type AttributSegment,
  type CorpsDecision,
  type ResumeSegment,
  type SegmentDetail,
  type Sens,
} from '@irap/shared';
import type { Types } from 'mongoose';
import { versCalcul } from '../etoiles/calcul';
import { Photo, Segment } from '../models';

/** Confiance la plus basse parmi les propositions de l'IA ; null si l'IA n'a rien proposé (US-208). */
const confianceMin = (attributs: readonly { valeurIA?: string | null; confiance?: number | null }[] | undefined): number | null => {
  const confiances = (attributs ?? []).filter((a) => a.valeurIA != null && typeof a.confiance === 'number').map((a) => a.confiance!);
  return confiances.length > 0 ? Math.min(...confiances) : null;
};

/** Le segment photographié le plus proche de chaque côté, avec sa première photo (US-209). */
async function lireVoisins(campagne: Types.ObjectId, numero: number): Promise<SegmentDetail['voisins']> {
  const avecPhoto = await Photo.distinct('segment', { campagne, segment: { $ne: null } });
  const cote = (filtre: object, tri: 1 | -1) =>
    Segment.findOne({ _id: { $in: avecPhoto }, numero: filtre }).sort({ numero: tri }).select('numero pkDebut pkFin').lean();
  const voisins = await Promise.all([cote({ $lt: numero }, -1), cote({ $gt: numero }, 1)]);
  const lus = await Promise.all(
    voisins.map(async (v) => {
      if (!v) return null;
      const photo = await Photo.findOne({ campagne, segment: v._id }).sort({ prisLe: 1 }).select('_id').lean();
      return photo ? { numero: v.numero, pkDebut: v.pkDebut, pkFin: v.pkFin, photo: String(photo._id) } : null;
    }),
  );
  return lus.filter((v) => v !== null);
}

/**
 * Les segments de la campagne qui ont au moins une photo, dans l'ordre du parcours.
 * Avec `tous`, aussi ceux sans photo : on les saisit à la main (US-209).
 */
export async function listerSegments(campagne: Types.ObjectId, sens: Sens, tous = false): Promise<ResumeSegment[]> {
  const photos = await Photo.find({ campagne, segment: { $ne: null } }).sort({ prisLe: 1 }).select('segment').lean();
  const parSegment = new Map<string, string[]>();
  for (const p of photos) {
    const cle = String(p.segment);
    parSegment.set(cle, [...(parSegment.get(cle) ?? []), String(p._id)]);
  }
  const segments = await Segment.find(tous ? { campagne } : { _id: { $in: [...parSegment.keys()] } })
    .sort({ numero: sens === 'aller' ? 1 : -1 })
    .select('numero pkDebut pkFin statut attributs.valeurIA attributs.confiance')
    .lean();
  return segments.map((s) => ({
    id: String(s._id),
    numero: s.numero,
    pkDebut: s.pkDebut,
    pkFin: s.pkFin,
    statut: s.statut,
    photos: parSegment.get(String(s._id)) ?? [],
    confianceMin: confianceMin(s.attributs),
  }));
}

export async function lireSegment(id: unknown): Promise<SegmentDetail | null> {
  const s = await Segment.findById(id).populate('controlePar', 'nom').lean();
  if (!s) return null;
  const photos = await Photo.find({ campagne: s.campagne, segment: s._id }).sort({ prisLe: 1 }).select('pk prisLe capDeg vitesseKmh').lean();
  // Mongoose type mal les documents peuplés : un seul endroit pour le dire.
  const auteur = s.controlePar as unknown as { nom: string } | null | undefined;
  return {
    id: String(s._id),
    campagne: String(s.campagne),
    numero: s.numero,
    pkDebut: s.pkDebut,
    pkFin: s.pkFin,
    vitesseMoyenneKmh: s.vitesseMoyenneKmh ?? null,
    statut: s.statut,
    attributs: completerAttributs(s.attributs as AttributSegment[]),
    photos: photos.map((p) => ({
      id: String(p._id),
      pk: p.pk ?? null,
      prisLe: p.prisLe.toISOString(),
      capDeg: p.capDeg ?? null,
      vitesseKmh: p.vitesseKmh ?? null,
    })),
    controle: s.controleLe ? { par: auteur?.nom ?? '(compte supprimé)', le: s.controleLe.toISOString() } : null,
    calcul: versCalcul(s),
    photoInutilisable: s.photoInutilisable === true,
    voisins: await lireVoisins(s.campagne, s.numero),
    version: s.updatedAt.toISOString(),
  };
}

/**
 * Enregistre la décision. Renvoie false si le segment a changé depuis que le valideur l'a ouvert (un autre valideur, ou une
 * nouvelle proposition de l'IA) : il ne doit pas confirmer une valeur qu'il n'a pas vue.
 *
 * Validé : les 8 valeurs finales, avec leur origine, l'auteur et la date. Rejeté : aucune valeur finale, le segment reste
 * incomplet. Dans les deux cas, la valeur et la confiance de l'IA sont gardées.
 */
export async function enregistrerDecision(id: Types.ObjectId, decision: CorpsDecision, auteur: Types.ObjectId): Promise<boolean> {
  const version = new Date(decision.version);
  const s = await Segment.findOne({ _id: id, updatedAt: version }).select('attributs').lean();
  if (!s) return false;
  const le = new Date();
  const attributs = completerAttributs(s.attributs as AttributSegment[]).map(({ nom, valeurIA, confiance }) => {
    if (decision.decision === 'rejeter') {
      return { nom, valeurIA, confiance, valeurFinale: null, origine: valeurIA === null ? null : 'ia', validePar: null, valideLe: null };
    }
    const valeurFinale = decision.attributs[nom];
    return { nom, valeurIA, confiance, valeurFinale, origine: decision.photoInutilisable ? ('manuelle' as const) : origineDecision(valeurIA, valeurFinale), validePar: auteur, valideLe: le };
  });
  // Le même filtre à l'écriture : deux décisions en même temps, une seule passe.
  const r = await Segment.updateOne(
    { _id: id, updatedAt: version },
    {
      $set: {
        attributs,
        statut: decision.decision === 'valider' ? 'valide' : 'rejete',
        controlePar: auteur,
        controleLe: le,
        dureeControleS: decision.dureeS ?? null,
        photoInutilisable: decision.decision === 'valider' && decision.photoInutilisable === true,
      },
    },
  );
  return r.matchedCount === 1;
}