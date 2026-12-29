/** Annotation des images d'entraînement (IA-201). Le rôle est exigé route par route (docs/acces.md). */
import type { ProchaineImage } from '@irap/shared';
import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import path from 'node:path';
import { exigerRole } from '../auth/middleware';
import { repondreErreur } from '../erreurs';
import { envoyerImage } from '../fichiers';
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
      const image = await prochaineImage(new mongoose.Types.ObjectId(req.utilisateur!.id), new Date(), req.query.pre === '1');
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
      envoyerImage(res, path.join(photosDir, SOUS_DOSSIER), image.fichier, next);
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