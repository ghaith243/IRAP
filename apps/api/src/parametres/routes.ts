/** GET /parameters et PATCH /parameters/:key (US-306). Administrateur (app.ts). */
import { estCleParametre, verifierParametre } from '@irap/shared';
import { Router } from 'express';
import mongoose from 'mongoose';
import { repondreErreur } from '../erreurs';
import { changerParametre, lireParametres } from './parametres';

export function routesParametres(): Router {
  const routeur = Router();

  routeur.get('/', async (_req, res, next) => {
    try {
      res.json(await lireParametres());
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.patch('/:key', async (req, res, next) => {
    try {
      const cle = req.params.key;
      if (!estCleParametre(cle)) return repondreErreur(res, 404, 'introuvable', 'Paramètre inconnu');
      const verdict = verifierParametre(cle, (req.body as { valeur?: unknown } | undefined)?.valeur);
      if ('erreur' in verdict) return repondreErreur(res, 400, 'requete_invalide', 'Valeur refusée', { valeur: verdict.erreur });
      const parametre = await changerParametre(cle, verdict.valeur, new mongoose.Types.ObjectId(req.utilisateur!.id));
      if (!parametre) return repondreErreur(res, 409, 'parametre_modifie', 'Ce paramètre vient d’être modifié par quelqu’un d’autre : rechargez la page');
      res.json(parametre);
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
