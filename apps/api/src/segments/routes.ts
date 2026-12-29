/**
 * Segments (US-206) : GET /segments/:id (valideur et consultant), POST /segments/:id/simulate (consultant, US-308) et PUT /segments/:id/attributes (valideur).
 * La liste des segments d'une campagne est dans campagnes/routes.ts (GET /campaigns/:id/segments).
 */
import { CODES_CONTRE_MESURES, type CodeContreMesure } from '@irap/shared';
import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { exigerRole } from '../auth/middleware';
import { repondreErreur } from '../erreurs';
import { calculerCampagne } from '../etoiles/calcul';
import { simulerSegment } from '../etoiles/simulation';
import { Campaign, Segment } from '../models';
import { lireDecision } from './decision';
import { enregistrerDecision, lireSegment } from './segments';

const introuvable = (res: Response) => repondreErreur(res, 404, 'introuvable', 'Segment introuvable');

/** À monter derrière exigerConnexion. */
export function routesSegments(): Router {
  const routeur = Router();

  routeur.get('/:id', exigerRole('valideur', 'consultant'), async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const segment = await lireSegment(req.params.id);
      return segment ? res.json(segment) : introuvable(res);
    } catch (erreur) {
      next(erreur);
    }
  });

  // US-308 : POST pour envoyer la liste des contre-mesures, mais rien n'est enregistré.
  routeur.post('/:id/simulate', exigerRole('consultant'), async (req, res, next) => {
    try {
      const id = String(req.params.id);
      if (!mongoose.isValidObjectId(id)) return introuvable(res);
      const mesures: unknown = req.body?.mesures;
      if (!Array.isArray(mesures) || !mesures.every((m) => (CODES_CONTRE_MESURES as unknown[]).includes(m))) {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { mesures: `Une liste parmi : ${CODES_CONTRE_MESURES.join(', ')}` });
      }
      const simulation = await simulerSegment(id, mesures as CodeContreMesure[]);
      if (simulation === 'incomplet') return repondreErreur(res, 409, 'segment_incomplet', 'Ce segment n’a pas encore d’étoiles');
      return simulation ? res.json(simulation) : introuvable(res);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.put('/:id/attributes', exigerRole('valideur'), async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const lu = lireDecision(req.body);
      if ('champs' in lu) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', lu.champs);
      const segment = await Segment.findById(req.params.id).select('campagne numero').lean();
      if (!segment) return introuvable(res);
      const campagne = await Campaign.findById(segment.campagne).select('statut').lean();
      if (campagne?.statut !== 'en_cours' && campagne?.statut !== 'terminee') {
        return repondreErreur(res, 409, 'campagne_fermee', 'On ne contrôle que les segments d’une campagne en cours ou terminée');
      }
      const auteur = new mongoose.Types.ObjectId(req.utilisateur!.id);
      if (!(await enregistrerDecision(segment._id, lu.decision, auteur))) {
        return repondreErreur(res, 409, 'segment_modifie', 'Ce segment a changé depuis que vous l’avez ouvert : vérifiez-le avant de décider');
      }
      // La décision est enregistrée : un calcul raté ne doit pas la faire croire perdue. « Recalculer » le rattrapera.
      await calculerCampagne(segment.campagne, segment.numero).catch((e: unknown) => console.error('[etoiles] calcul raté :', e));
      res.json(await lireSegment(segment._id));
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
