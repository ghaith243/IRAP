/**
 * Analyse des photos par l'IA, en arrière-plan (F2.1, F2.2, US-205).
 *
 * Chaque photo reçue attend avec le statut « en_attente ». La tâche les envoie une par une au service IA, garde ses
 * 8 propositions sur la photo, puis met à jour celles du segment. Pas de file de messages : le statut en base suffit,
 * et l'analyse reprend là où elle en était après un redémarrage.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Types } from 'mongoose';
import { baseConnectee } from '../db';
import { Photo, Segment } from '../models';
import { ServiceIAInjoignable, type AnalyserImage } from './client';
import { PredictionInvalide, proposerPourSegment, type Proposition } from './prediction';

/** Après ce nombre d'échecs du service sur une même photo, elle passe en erreur. */
export const ESSAIS_MAX = 3;
const INTERVALLE_MS = 30_000;

/**
 * Recalcule ce que l'IA propose pour un segment, à partir de toutes ses photos analysées.
 *
 * Seul un attribut que personne n'a encore contrôlé est modifié (origine vide ou « ia ») : dès qu'un valideur a décidé,
 * la valeur de l'IA reste celle qu'il avait sous les yeux. La valeur finale n'est jamais touchée ici.
 */
export async function majPropositions(segment: Types.ObjectId): Promise<void> {
  const photos = await Photo.find({ segment, statutIA: 'analysee' }).sort({ prisLe: 1 }).select('predictions').lean();
  const propositions = proposerPourSegment(photos.map((p) => (p.predictions ?? []) as Proposition[]));
  if (propositions.length === 0) return;
  await Segment.bulkWrite(
    propositions.map(({ nom, valeur, confiance }) => ({
      updateOne: {
        filter: { _id: segment, attributs: { $elemMatch: { nom, origine: { $in: [null, 'ia'] } } } },
        update: { $set: { 'attributs.$.valeurIA': valeur, 'attributs.$.confiance': confiance, 'attributs.$.origine': 'ia' } },
      },
    })),
  );
}

/** Retire les propositions des segments qui n'ont plus de photo (après un nouveau rattachement), puis refait les autres. */
export async function refairePropositions(campagne: Types.ObjectId): Promise<void> {
  await Segment.updateMany(
    { campagne },
    { $set: { 'attributs.$[a].valeurIA': null, 'attributs.$[a].confiance': null, 'attributs.$[a].origine': null } },
    { arrayFilters: [{ 'a.origine': 'ia' }] },
  );
  const segments = await Photo.distinct('segment', { campagne, segment: { $ne: null }, statutIA: 'analysee' });
  for (const segment of segments) await majPropositions(segment as Types.ObjectId);
}

/**
 * Analyse toutes les photos en attente. S'arrête à la première panne du service : renvoie alors false, et la tâche
 * réessaiera. Les photos hors itinéraire ne sont pas analysées : elles n'appartiennent à aucun segment.
 */
export async function analyserEnAttente(analyser: AnalyserImage, photosDir: string): Promise<boolean> {
  for (;;) {
    const photo = await Photo.findOne({ statutIA: 'en_attente', segment: { $ne: null } })
      .sort({ essaisIA: 1, prisLe: 1 })
      .select('fichier segment essaisIA')
      .lean();
    if (!photo) return true;

    try {
      const image = await readFile(path.join(photosDir, photo.fichier)).catch((cause: unknown) => {
        throw new PredictionInvalide('Fichier de la photo introuvable', { cause });
      });
      const { versionModele, propositions } = await analyser(image);
      await Photo.updateOne(
        { _id: photo._id },
        { $set: { statutIA: 'analysee', predictions: propositions, versionModele, analyseLe: new Date(), erreurIA: null } },
      );
    } catch (erreur) {
      if (erreur instanceof ServiceIAInjoignable) return false;
      const definitive = erreur instanceof PredictionInvalide || (photo.essaisIA ?? 0) + 1 >= ESSAIS_MAX;
      const message = (erreur as Error).message;
      await Photo.updateOne(
        { _id: photo._id },
        { $set: { statutIA: definitive ? 'erreur' : 'en_attente', erreurIA: message }, $inc: { essaisIA: 1 } },
      );
      console.warn(`[ia] photo ${String(photo._id)} : ${message}${definitive ? '' : ', nouvel essai plus tard'}`);
      if (definitive) continue;
      return false;
    }
    await majPropositions(photo.segment!);
  }
}

/** Tâche de fond : un passage à la fois, réveillée à chaque photo reçue et toutes les 30 s. */
export class TacheAnalyse {
  private enCours = false;
  private encore = false;
  private enPanne = false;

  constructor(private readonly passer: () => Promise<boolean>) {}

  demarrer(): void {
    // unref : la tâche n'empêche pas l'API de s'arrêter.
    setInterval(() => void this.reveiller(), INTERVALLE_MS).unref();
  }

  readonly reveiller = async (): Promise<void> => {
    if (this.enCours) {
      this.encore = true;
      return;
    }
    this.enCours = true;
    try {
      do {
        this.encore = false;
        const termine = await this.passer();
        // Une seule ligne par panne, pas une toutes les 30 s.
        if (!termine && !this.enPanne) console.warn('[ia] analyse interrompue : les photos restent en attente, nouvel essai toutes les 30 s');
        this.enPanne = !termine;
      } while (this.encore && !this.enPanne);
    } catch (erreur) {
      console.error('[ia] analyse interrompue :', erreur);
    } finally {
      this.enCours = false;
    }
  };
}

export function creerTacheAnalyse(analyser: AnalyserImage, photosDir: string): TacheAnalyse {
  return new TacheAnalyse(async () => (baseConnectee() ? analyserEnAttente(analyser, photosDir) : true));
}
