/** Annotation des images d'entraînement (IA-201). Le rôle est exigé route par route (docs/acces.md). */
import type { ProchaineImage } from '@irap/shared';
import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import path from 'node:path';
import { exigerRole } from '../auth/middleware';
import { repondreErreur } from '../erreurs';
import { ImageEntrainement } from '../models';
import { lireAnnotation } from './corps';
import { SOUS_DOSSIER, enregistrerAnnotation, exporterCsv, lireAvancement, prochaineImage, versImage } from './images';

const introuvable = (res: Response) => repondreErreur(res, 404, 'introuvable', 'Image introuvable');

/** À monter derrière exigerConnexion. */
export function routesAnnotation(photosDir: string): Router {
  const routeur = Router();
  const annotateur = exigerRole('valideur');

  routeur.get('/avancement', exigerRole('valideur', 'administrateur'), async (_req, res, next) => {
    try {
      res.json(await lireAvancement());
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/export.csv', exigerRole('administrateur'), async (_req, res, next) => {
    try {
      const csv = await exporterCsv();
      res.attachment('annotations.csv').type('text/csv; charset=utf-8').send(csv);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/next', annotateur, async (req, res, next) => {
    try {
      const image = await prochaineImage(new mongoose.Types.ObjectId(req.utilisateur!.id));
      const reponse: ProchaineImage = { image, avancement: await lireAvancement() };
      res.json(reponse);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/images/:id', annotateur, async (req, res, next) => {
    try {
      const image = mongoose.isValidObjectId(req.params.id) ? await ImageEntrainement.findById(req.params.id).lean() : null;
      return image ? res.json(versImage(image)) : introuvable(res);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/images/:id/file', annotateur, async (req, res, next) => {
    try {
      const image = mongoose.isValidObjectId(req.params.id) ? await ImageEntrainement.findById(req.params.id).select('fichier').lean() : null;
      if (!image) return introuvable(res);
      const options = { root: path.join(photosDir, SOUS_DOSSIER), headers: { 'Cache-Control': 'private, max-age=86400, immutable' }, cacheControl: false };
      res.sendFile(image.fichier, options, (erreur?: Error & { status?: number }) => {
        if (!erreur || res.headersSent) return;
        res.removeHeader('Cache-Control');
        if (erreur.status === 404) return repondreErreur(res, 404, 'introuvable', 'Le fichier de cette image est introuvable sur le serveur');
        next(erreur);
      });
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.put('/images/:id', annotateur, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const lu = lireAnnotation(req.body);
      if ('champs' in lu) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', lu.champs);
      const image = await enregistrerAnnotation(String(req.params.id), lu.annotation, new mongoose.Types.ObjectId(req.utilisateur!.id));
      return image ? res.json(image) : introuvable(res);
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
