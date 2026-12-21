/** GET et POST /traffic, DELETE /traffic/:id : TMJA d'une route ou d'une portion, avec son année (US-403). Administrateur (app.ts). */
import { verifierTrafic, type CorpsTrafic, type MesureTrafic } from '@irap/shared';
import { Router } from 'express';
import mongoose from 'mongoose';
import { repondreErreur } from '../erreurs';
import { Route, Trafic } from '../models';

interface TraficLu {
  _id: unknown;
  route: unknown;
  tmja: number;
  annee: number;
  pkDebut?: number | null;
  pkFin?: number | null;
  source?: 'saisie' | 'fictif' | null;
}

const versMesure = (t: TraficLu, noms: Map<string, string>): MesureTrafic => ({
  id: String(t._id),
  route: { id: String(t.route), nom: noms.get(String(t.route)) ?? '(route supprimée)' },
  tmja: t.tmja,
  annee: t.annee,
  pkDebut: t.pkDebut ?? null,
  pkFin: t.pkFin ?? null,
  source: t.source ?? 'saisie',
});

export function routesTrafic(): Router {
  const routeur = Router();

  routeur.get('/', async (req, res, next) => {
    try {
      const { route } = req.query;
      if (route !== undefined && !(typeof route === 'string' && mongoose.isValidObjectId(route))) {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { route: 'Identifiant de route invalide' });
      }
      const [lus, routes] = await Promise.all([
        Trafic.find(route ? { route } : {}).sort({ annee: -1, pkDebut: 1, _id: 1 }).lean(),
        Route.find().select('nom').lean(),
      ]);
      const noms = new Map(routes.map((r) => [String(r._id), r.nom]));
      res.json(lus.map((t) => versMesure(t, noms)));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/', async (req, res, next) => {
    try {
      const c = (req.body ?? {}) as Partial<CorpsTrafic>;
      const idRoute = typeof c.route === 'string' ? c.route : '';
      const route = mongoose.isValidObjectId(idRoute) ? await Route.findById(idRoute).select('nom pkDebut pkFin').lean() : null;
      if (!route) return repondreErreur(res, 400, 'requete_invalide', 'Mesure refusée', { route: 'Route inconnue' });
      const verdict = verifierTrafic({ tmja: c.tmja ?? '', annee: c.annee ?? '', pkDebut: c.pkDebut, pkFin: c.pkFin }, route);
      if ('champs' in verdict) return repondreErreur(res, 400, 'requete_invalide', 'Mesure refusée', verdict.champs);
      const { tmja, annee, pkDebut, pkFin } = verdict.trafic;
      // Une seule mesure par route, portion et année : une deuxième serait ambiguë pour le calcul du risque.
      if (await Trafic.exists({ route: route._id, annee, pkDebut, pkFin })) {
        return repondreErreur(res, 409, 'doublon', `Un TMJA de ${annee} est déjà enregistré pour ${pkDebut === null ? 'toute la route' : 'cette portion'} : supprimez-le d'abord`);
      }
      const cree = await Trafic.create({ route: route._id, tmja, annee, pkDebut, pkFin, source: 'saisie' });
      res.status(201).json(versMesure(cree.toObject(), new Map([[String(route._id), route.nom]])));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.delete('/:id', async (req, res, next) => {
    try {
      const supprime = mongoose.isValidObjectId(req.params.id) ? await Trafic.findByIdAndDelete(req.params.id).lean() : null;
      if (!supprime) return repondreErreur(res, 404, 'introuvable', 'Mesure de trafic introuvable');
      res.status(204).end();
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
