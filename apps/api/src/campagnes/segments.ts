/** Segments d'une campagne en base : création, rattachement des photos, vitesse moyenne (US-110). */
import { CODES_ATTRIBUTS, etendueCampagne, type EtenduePk } from '@irap/shared';
import type { Types } from 'mongoose';
import {
  moyenneKmh,
  nombreSegments,
  rattacher,
  segmentsDeCampagne,
  vitesseTrajet,
  type PointVitesse,
  type RouteTracee,
} from '../geo/rattachement';
import { calculerCampagne } from '../etoiles/calcul';
import { refairePropositions } from '../ia/analyse';
import { Campaign, Photo, Segment } from '../models';

/** Ce qu'il faut savoir d'une campagne pour la découper. */
export interface Itineraire {
  campagne: Types.ObjectId;
  route: RouteTracee;
  etendue: EtenduePk;
}

/** null si la campagne ou sa route n'existe pas. */
export async function lireItineraire(id: unknown): Promise<Itineraire | null> {
  const c = await Campaign.findById(id).select('route pkDebut pkFin').populate('route', 'pkDebut pkFin trace').lean();
  // Mongoose type mal les documents peuplés : un seul endroit pour le dire.
  const route = c?.route as unknown as RouteTracee | null | undefined;
  if (!c || !route) return null;
  return { campagne: c._id, route, etendue: etendueCampagne(c, route) };
}

/**
 * Crée les segments qui manquent, avec leurs 8 attributs encore vides. Sans effet s'ils existent tous : une campagne
 * créée avant US-110, ou dont la création a été interrompue, est ainsi complétée à sa première photo.
 */
export async function assurerSegments({ campagne, route, etendue }: Itineraire): Promise<number> {
  const attendus = nombreSegments(etendue);
  if ((await Segment.countDocuments({ campagne })) === attendus) return attendus;
  const presents = new Set((await Segment.find({ campagne }).select('numero').lean()).map((s) => s.numero));
  const manquants = segmentsDeCampagne(route, etendue).filter((s) => !presents.has(s.numero));
  try {
    await Segment.insertMany(
      manquants.map((s) => ({ ...s, campagne, attributs: CODES_ATTRIBUTS.map((nom) => ({ nom })) })),
      { ordered: false },
    );
  } catch (erreur) {
    // Deux photos reçues en même temps : l'index unique (campagne, numéro) garde un seul exemplaire de chaque segment.
    if ((erreur as { code?: number }).code !== 11000) throw erreur;
  }
  return attendus;
}

/** Après un changement de route ou de PK (campagne préparée, donc sans photo) : nouveau découpage. */
export async function redecouper(id: unknown): Promise<void> {
  const itineraire = await lireItineraire(id);
  if (!itineraire) return;
  await Segment.deleteMany({ campagne: itineraire.campagne });
  await assurerSegments(itineraire);
}

export interface PlacePhoto {
  segment: Types.ObjectId | null;
  pk: number | null;
  horsItineraire: boolean;
}

/** Segment, PK et « hors itinéraire » d'une photo. Les segments doivent exister (assurerSegments). */
export async function placer(itineraire: Itineraire, position: [number, number], distanceMaxM: number): Promise<PlacePhoto> {
  const r = rattacher(itineraire.route, itineraire.etendue, position, distanceMaxM);
  if (r.horsItineraire) return { segment: null, pk: null, horsItineraire: true };
  const segment = await Segment.findOne({ campagne: itineraire.campagne, numero: r.numero }).select('_id').lean();
  if (!segment) throw new Error(`Segment ${r.numero} introuvable dans la campagne ${String(itineraire.campagne)}`);
  return { segment: segment._id, pk: r.pk, horsItineraire: false };
}

/** Vitesse moyenne de chaque segment qui a des photos, à partir de toutes les photos de la campagne dans l'ordre de prise. */
export function vitessesParSegment(photos: (PointVitesse & { segment?: unknown })[]): Map<string, number | null> {
  const vitesses = new Map<string, (number | null)[]>();
  photos.forEach((p, i) => {
    if (!p.segment) return;
    const cle = String(p.segment);
    vitesses.set(cle, [...(vitesses.get(cle) ?? []), vitesseTrajet(p, photos[i - 1] ?? null)]);
  });
  return new Map([...vitesses].map(([segment, v]) => [segment, moyenneKmh(v)]));
}

/**
 * Recalcule la vitesse moyenne des segments touchés par l'arrivée d'une photo : le sien, et celui de la photo suivante
 * (les photos peuvent arriver dans le désordre, après un nouvel essai).
 */
export async function majVitesses(campagne: Types.ObjectId, photo: { prisLe: Date; segment: Types.ObjectId | null }): Promise<void> {
  const suivante = await Photo.findOne({ campagne, prisLe: { $gt: photo.prisLe } }).sort({ prisLe: 1 }).select('segment').lean();
  const touches = new Map([photo.segment, suivante?.segment].filter((s) => s !== null && s !== undefined).map((s) => [String(s), s]));
  for (const segment of touches.values()) {
    const siennes = await Photo.find({ campagne, segment }).select('prisLe pk vitesseKmh').lean();
    const vitesses = await Promise.all(
      siennes.map(async (p) => {
        const precedente = await Photo.findOne({ campagne, prisLe: { $lt: p.prisLe } }).sort({ prisLe: -1 }).select('prisLe pk vitesseKmh').lean();
        return vitesseTrajet(enPoint(p), precedente ? enPoint(precedente) : null);
      }),
    );
    const s = await Segment.findByIdAndUpdate(segment, { $set: { vitesseMoyenneKmh: moyenneKmh(vitesses) } }).select('statut numero').lean();
    // Une photo arrivée après la validation peut changer la vitesse, donc les étoiles.
    if (s?.statut === 'valide') await calculerCampagne(campagne, s.numero);
  }
}

const enPoint = (p: { prisLe: Date; pk?: number | null; vitesseKmh?: number | null }): PointVitesse => ({
  prisLe: p.prisLe,
  pk: p.pk ?? null,
  vitesseKmh: p.vitesseKmh ?? null,
});

/**
 * Refait tout le rattachement d'une campagne : géométrie des segments, place de chaque photo, vitesses.
 * Pour les photos reçues avant US-110, un nouveau tracé ou un autre seuil. Les attributs validés ne changent pas.
 */
export async function rattacherCampagne(itineraire: Itineraire, distanceMaxM: number) {
  const { campagne, route, etendue } = itineraire;
  const segments = await assurerSegments(itineraire);
  await Segment.bulkWrite(
    segmentsDeCampagne(route, etendue).map(({ numero, ...reste }) => ({
      updateOne: { filter: { campagne, numero }, update: { $set: { ...reste, vitesseMoyenneKmh: null } } },
    })),
  );

  const photos = await Photo.find({ campagne }).sort({ prisLe: 1 }).select('position prisLe vitesseKmh').lean();
  const placees: (PointVitesse & PlacePhoto)[] = [];
  for (const p of photos) {
    const place = await placer(itineraire, p.position.coordinates as unknown as [number, number], distanceMaxM);
    await Photo.updateOne({ _id: p._id }, { $set: place });
    placees.push({ ...place, prisLe: p.prisLe, vitesseKmh: p.vitesseKmh ?? null });
  }
  for (const [segment, vitesseMoyenneKmh] of vitessesParSegment(placees)) {
    await Segment.updateOne({ _id: segment }, { $set: { vitesseMoyenneKmh } });
  }
  // Une photo qui change de segment emporte ce que l'IA en a dit.
  await refairePropositions(campagne);
  // Les vitesses ont pu changer.
  await calculerCampagne(campagne);
  return {
    segments,
    photos: photos.length,
    avecPhoto: new Set(placees.filter((p) => p.segment).map((p) => String(p.segment))).size,
    horsItineraire: placees.filter((p) => p.horsItineraire).length,
  };
}

/** Segments de la campagne, segments qui ont au moins une photo, et photos hors itinéraire. */
export async function lireCouverture(campagne: Types.ObjectId) {
  const [segments, avecPhoto, horsItineraire] = await Promise.all([
    Segment.countDocuments({ campagne }),
    Photo.distinct('segment', { campagne, segment: { $ne: null } }),
    Photo.countDocuments({ campagne, horsItineraire: true }),
  ]);
  return { segments, avecPhoto: avecPhoto.length, horsItineraire };
}

/** Où en est l'analyse des photos par l'IA. Les photos hors itinéraire ne sont pas analysées. */
export async function lireAnalyse(campagne: Types.ObjectId) {
  const compter = (statutIA: 'analysee' | 'en_attente' | 'erreur') => Photo.countDocuments({ campagne, segment: { $ne: null }, statutIA });
  const [analysees, enAttente, erreurs] = await Promise.all([compter('analysee'), compter('en_attente'), compter('erreur')]);
  return { analysees, enAttente, erreurs };
}
