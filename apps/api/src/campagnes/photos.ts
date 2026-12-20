/**
 * Réception d'une photo (US-109) : POST /campaigns/:id/photos, en multipart/form-data
 * (« metadonnees » en JSON, « image » et « miniature » en JPEG).
 *
 * L'envoi est idempotent : le téléphone garde la photo tant qu'il n'a pas l'accusé, et peut donc la renvoyer.
 * Un clientId déjà reçu redonne l'accusé d'origine (200), sans rien enregistrer.
 *
 * À la réception, la photo est rattachée à son segment de 100 m, ou marquée « hors itinéraire » (US-110).
 */
import { TAILLE_MAX_IMAGE, type AccusePhoto } from '@irap/shared';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { repondreErreur } from '../erreurs';
import { Campaign, Photo } from '../models';
import { estJpeg, lireMetadonnees } from './metadonnees';
import { lireDistanceHorsItineraireM } from './reglages';
import { assurerSegments, lireItineraire, majVitesses, placer } from './segments';

const formulaire = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: TAILLE_MAX_IMAGE, files: 2, fields: 1, fieldSize: 10_000 },
}).fields([
  { name: 'image', maxCount: 1 },
  { name: 'miniature', maxCount: 1 },
]);

/** Lit le formulaire ; une erreur de multer est une faute du client (400, ou 413 si un fichier est trop gros). */
export const lireFormulaire: RequestHandler = (req, res, next) => {
  formulaire(req, res, (erreur: unknown) => {
    if (!erreur) return next();
    if (erreur instanceof multer.MulterError && erreur.code === 'LIMIT_FILE_SIZE') {
      return repondreErreur(res, 413, 'requete_trop_grande', 'La photo est trop lourde');
    }
    return repondreErreur(res, 400, 'requete_invalide', 'Le formulaire de la photo est illisible');
  });
};

/** 404 si la campagne n'est pas confiée à l'utilisateur : contrôlé avant de lire les images. */
export async function exigerSaCampagne(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const sienne = mongoose.isValidObjectId(id) && (await Campaign.exists({ _id: id, collecteur: req.utilisateur!.id }));
    if (!sienne) return repondreErreur(res, 404, 'introuvable', 'Campagne introuvable');
    next();
  } catch (erreur) {
    next(erreur);
  }
}

interface PhotoLue {
  _id: unknown;
  clientId: string;
  campagne: unknown;
  segment?: unknown;
}
const accuse = (p: PhotoLue): AccusePhoto => ({ photoId: String(p._id), clientId: p.clientId, segment: p.segment ? String(p.segment) : null });

/** Windows refuse un renommage quand un autre envoi de la même photo écrit le même fichier au même moment. */
const CODES_FICHIER_OCCUPE = new Set(['EPERM', 'EACCES', 'EBUSY']);
const ESSAIS_RENOMMAGE = 5;
const existe = (chemin: string) => access(chemin).then(() => true, () => false);

/** Renomme ; si Windows dit « occupé », réessaie un peu, puis garde le fichier déjà posé par l'autre envoi. */
export async function renommer(provisoire: string, chemin: string, renommage: typeof rename = rename): Promise<void> {
  for (let essai = 1; ; essai++) {
    try {
      return await renommage(provisoire, chemin);
    } catch (erreur) {
      const code = (erreur as NodeJS.ErrnoException).code;
      if (!code || !CODES_FICHIER_OCCUPE.has(code)) throw erreur;
      if (essai >= ESSAIS_RENOMMAGE) {
        // Même nom = même photo du téléphone (clientId) : le fichier déjà en place est le bon.
        if (await existe(chemin)) return;
        throw erreur;
      }
      await new Promise((r) => setTimeout(r, 20 * essai));
    }
  }
}

/** Écrit sous un nom provisoire puis renomme : un fichier à moitié écrit n'a jamais son nom définitif. */
async function ecrire(chemin: string, contenu: Buffer): Promise<void> {
  const provisoire = `${chemin}.${randomUUID()}.tmp`;
  try {
    await writeFile(provisoire, contenu);
    await renommer(provisoire, chemin);
  } finally {
    // Après un renommage réussi, il n'existe plus ; sinon, on ne laisse pas de fichier .tmp traîner.
    await rm(provisoire, { force: true });
  }
}

export function recevoirPhoto(photosDir: string, surPhotoRecue?: () => void): RequestHandler {
  return async (req, res, next) => {
    try {
      const campagne = String(req.params.id).toLowerCase();
      const fichiers = (req.files ?? {}) as Record<string, Express.Multer.File[] | undefined>;
      const image = fichiers.image?.[0]?.buffer;
      const miniature = fichiers.miniature?.[0]?.buffer;

      const verdict = lireMetadonnees((req.body as { metadonnees?: unknown } | undefined)?.metadonnees, campagne);
      const champs = 'champs' in verdict ? { ...verdict.champs } : {};
      if (!estJpeg(image)) champs.image = 'Une image JPEG est attendue';
      if (!estJpeg(miniature)) champs.miniature = 'Une miniature JPEG est attendue';
      if ('champs' in verdict || !estJpeg(image) || !estJpeg(miniature)) {
        return repondreErreur(res, 400, 'requete_invalide', 'Photo invalide', champs);
      }
      const { clientId, lat, lon, ...mesures } = verdict.donnees;

      const repondreDejaRecue = (p: PhotoLue) =>
        String(p.campagne) === campagne
          ? res.status(200).json(accuse(p))
          : repondreErreur(res, 409, 'photo_autre_campagne', 'Cette photo est déjà enregistrée dans une autre campagne');

      const dejaRecue = await Photo.findOne({ clientId }).lean();
      if (dejaRecue) return repondreDejaRecue(dejaRecue);

      // Une campagne terminée accepte encore les photos restées sur le téléphone.
      const lue = await Campaign.findById(campagne).select('statut').lean();
      if (!lue) return repondreErreur(res, 404, 'introuvable', 'Campagne introuvable');
      if (lue.statut !== 'en_cours' && lue.statut !== 'terminee') {
        return repondreErreur(res, 409, 'campagne_fermee', `Une campagne « ${lue.statut} » ne reçoit pas de photos`, { statut: lue.statut });
      }

      const itineraire = await lireItineraire(campagne);
      if (!itineraire) return repondreErreur(res, 404, 'introuvable', 'La route de cette campagne est introuvable');
      await assurerSegments(itineraire);
      const place = await placer(itineraire, [lon, lat], await lireDistanceHorsItineraireM());

      // Chemins relatifs à PHOTOS_DIR, toujours avec « / » : la base reste lisible d'un système à l'autre.
      const fichier = `${campagne}/${clientId}.jpg`;
      const cheminMiniature = `${campagne}/${clientId}_min.jpg`;
      await mkdir(path.join(photosDir, campagne), { recursive: true });
      await ecrire(path.join(photosDir, fichier), image);
      await ecrire(path.join(photosDir, cheminMiniature), miniature);

      try {
        const creee = await Photo.create({
          clientId,
          campagne,
          fichier,
          miniature: cheminMiniature,
          position: { type: 'Point', coordinates: [lon, lat] },
          ...mesures,
          ...place,
        });
        // La photo est enregistrée : une vitesse non recalculée ne doit pas la faire renvoyer par le téléphone.
        await majVitesses(itineraire.campagne, { prisLe: creee.prisLe, segment: place.segment }).catch((e: unknown) =>
          console.error(`[photos] vitesse non recalculée pour ${clientId} :`, e),
        );
        res.status(201).json(accuse(creee));
        surPhotoRecue?.();
      } catch (erreur) {
        // Deux envois simultanés de la même photo : l'index unique n'en garde qu'un, l'autre reçoit le même accusé.
        const autre = await Photo.findOne({ clientId }).lean();
        if (autre) return repondreDejaRecue(autre);
        await Promise.all([fichier, cheminMiniature].map((f) => rm(path.join(photosDir, f), { force: true })));
        throw erreur;
      }
    } catch (erreur) {
      next(erreur);
    }
  };
}
