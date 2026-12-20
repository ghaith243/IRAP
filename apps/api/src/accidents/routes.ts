/** GET et POST /accidents, DELETE /accidents/:id (US-401), POST /accidents/import?dryRun=true (US-402). Administrateur (app.ts). */
import type { AccidentLu } from '@irap/shared';
import { Router } from 'express';
import mongoose from 'mongoose';
import { repondreErreur } from '../erreurs';
import { Accident, Route } from '../models';
import { enJour, importerAccidents, listerAccidents, versRouteConnue } from './accidents';
import { controlerAccident } from './controle';

const enTexte = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

export function routesAccidents(): Router {
  const routeur = Router();

  routeur.get('/', async (req, res, next) => {
    try {
      const { route } = req.query;
      if (route !== undefined && !(typeof route === 'string' && mongoose.isValidObjectId(route))) {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { route: 'Identifiant de route invalide' });
      }
      res.json(await listerAccidents(route));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/', async (req, res, next) => {
    try {
      const c = (req.body ?? {}) as Record<string, unknown>;
      const idRoute = enTexte(c.route);
      const route = mongoose.isValidObjectId(idRoute) ? await Route.findById(idRoute).select('nom pkDebut pkFin').lean() : null;
      const verdict = controlerAccident(
        { date: enTexte(c.date), route: idRoute, pk: enTexte(c.pk), gravite: enTexte(c.gravite), usager: enTexte(c.usager) },
        route ? versRouteConnue(route) : undefined,
      );
      if ('champs' in verdict) return repondreErreur(res, 400, 'requete_invalide', 'Accident refusé', verdict.champs);
      const { date, ...reste } = verdict.accident;
      try {
        const cree = await Accident.create({ ...reste, date: enJour(date), source: 'saisie' });
        const reponse: AccidentLu = { ...verdict.accident, id: String(cree._id), route: { id: String(route!._id), nom: route!.nom }, source: 'saisie' };
        res.status(201).json(reponse);
      } catch (e) {
        if ((e as { code?: number }).code !== 11000) throw e;
        repondreErreur(res, 409, 'doublon', 'Un accident de même date, route, PK et gravité est déjà enregistré');
      }
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/import', async (req, res, next) => {
    try {
      const c = (req.body ?? {}) as Record<string, unknown>;
      if (typeof c.csv !== 'string') return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { csv: 'Le contenu du fichier est attendu' });
      const r = await importerAccidents(c.csv, { ecrire: req.query.dryRun !== 'true', fictif: c.fictif === true });
      if ('erreur' in r) return repondreErreur(res, 400, 'csv_illisible', r.erreur);
      res.json(r.rapport);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.delete('/:id', async (req, res, next) => {
    try {
      const supprime = mongoose.isValidObjectId(req.params.id) ? await Accident.findByIdAndDelete(req.params.id).lean() : null;
      if (!supprime) return repondreErreur(res, 404, 'introuvable', 'Accident introuvable');
      res.status(204).end();
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
