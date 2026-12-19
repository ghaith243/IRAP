/** Images d'entraînement : import depuis un dossier, distribution aux annotateurs, enregistrement (IA-201). */
import {
  csvAnnotations,
  trajetDe,
  type AvancementAnnotation,
  type CorpsAnnotation,
  type ImageAnnotation,
  type StatutAnnotation,
  type ValeursAttributs,
} from '@irap/shared';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Types } from 'mongoose';
import { ImageEntrainement } from '../models';

export const SOUS_DOSSIER = 'entrainement';
/** Une image ouverte puis abandonnée est redonnée à un autre annotateur après ce délai. */
export const RESERVATION_MS = 10 * 60_000;

interface ImageLue {
  _id: Types.ObjectId;
  fichier: string;
  statut: StatutAnnotation;
  attributs: { nom: string; valeur: string }[];
}

const enValeurs = (attributs: ImageLue['attributs']) => Object.fromEntries(attributs.map((a) => [a.nom, a.valeur])) as ValeursAttributs;

export const versImage = (i: ImageLue): ImageAnnotation => ({
  id: String(i._id),
  fichier: i.fichier,
  trajet: trajetDe(i.fichier),
  statut: i.statut,
  attributs: i.statut === 'annotee' ? enValeurs(i.attributs) : null,
});

/** Copie les .jpg du dossier et les inscrit en base. Une image déjà importée (même nom) n'est jamais touchée. */
export async function importerImages(dossier: string, photosDir: string): Promise<{ nouvelles: number; dejaLa: number }> {
  const fichiers = (await readdir(dossier)).filter((f) => /\.jpe?g$/i.test(f)).sort();
  const connues = new Set((await ImageEntrainement.find({ fichier: { $in: fichiers } }).select('fichier').lean()).map((i) => i.fichier));
  const destination = path.join(photosDir, SOUS_DOSSIER);
  await mkdir(destination, { recursive: true });
  let nouvelles = 0;
  for (const fichier of fichiers) {
    if (connues.has(fichier)) continue;
    // Le fichier d'abord : pas d'image en base sans son fichier.
    await copyFile(path.join(dossier, fichier), path.join(destination, fichier));
    await ImageEntrainement.create({ fichier });
    nouvelles += 1;
  }
  return { nouvelles, dejaLa: fichiers.length - nouvelles };
}

export async function lireAvancement(): Promise<AvancementAnnotation> {
  const [total, annotees, ecartees] = await Promise.all([
    ImageEntrainement.countDocuments(),
    ImageEntrainement.countDocuments({ statut: 'annotee' }),
    ImageEntrainement.countDocuments({ statut: 'ecartee' }),
  ]);
  return { total, annotees, ecartees };
}

/**
 * L'image où l'annotateur s'était arrêté, sinon la première qui n'est ouverte chez personne. Elle lui est réservée pour
 * quelques minutes : plusieurs annotateurs travaillent en même temps sans faire deux fois la même.
 */
export async function prochaineImage(annotateur: Types.ObjectId, maintenant = new Date()): Promise<ImageAnnotation | null> {
  const reserver = (filtre: Record<string, unknown>) =>
    ImageEntrainement.findOneAndUpdate(
      { statut: 'a_annoter', ...filtre },
      { $set: { reservePar: annotateur, reserveLe: maintenant } },
      { sort: { fichier: 1 }, returnDocument: 'after' },
    ).lean<ImageLue>();
  const image =
    (await reserver({ reservePar: annotateur })) ??
    (await reserver({ $or: [{ reservePar: null }, { reserveLe: { $lt: new Date(maintenant.getTime() - RESERVATION_MS) } }] }));
  return image ? versImage(image) : null;
}

/** null si l'image n'existe pas. On peut revenir sur une image déjà annotée ou écartée. */
export async function enregistrerAnnotation(id: string, corps: CorpsAnnotation, annotateur: Types.ObjectId): Promise<ImageAnnotation | null> {
  const annote = corps.decision === 'annoter';
  const image = await ImageEntrainement.findByIdAndUpdate(
    id,
    {
      $set: {
        statut: annote ? 'annotee' : 'ecartee',
        attributs: annote ? Object.entries(corps.attributs).map(([nom, valeur]) => ({ nom, valeur })) : [],
        // Une image revue arrive sans durée : on garde le temps de la première annotation.
        ...(annote && corps.dureeS !== undefined ? { dureeS: corps.dureeS } : {}),
        annotePar: annotateur,
        annoteLe: new Date(),
        reservePar: null,
        reserveLe: null,
      },
    },
    { returnDocument: 'after' },
  ).lean<ImageLue>();
  return image ? versImage(image) : null;
}

export async function exporterCsv(): Promise<string> {
  const images = await ImageEntrainement.find({ statut: 'annotee' }).sort({ fichier: 1 }).select('fichier attributs').lean<ImageLue[]>();
  return csvAnnotations(images.map((i) => ({ fichier: i.fichier, attributs: enValeurs(i.attributs) })));
}
