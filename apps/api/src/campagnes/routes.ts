/** GET /campaigns, GET /campaigns/:id, PATCH /campaigns/:id/statut (US-106). */
import { STATUTS_CAMPAGNE, type CampagneDetail, type CampagneResume, type StatutCampagne } from '@irap/shared';
import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import { exigerRole } from '../auth/middleware';
import { repondreErreur } from '../erreurs';
import { Campaign } from '../models';
import { lirePrecisionMaxM } from './reglages';
import { transitionAutorisee } from './transitions';

/**
 * Règle d'accès (docs/acces.md) : l'administrateur gère, le collecteur collecte.
 * - Lecture d'une campagne : l'administrateur les voit toutes (pour les gérer), le collecteur seulement les siennes.
 * - Liste : un administrateur SANS le rôle collecteur voit toutes les campagnes ; dès que le compte a le rôle collecteur,
 *   c'est la liste de l'écran de collecte : ses campagnes préparées ou en cours.
 * - Changement de statut : le collecteur seulement, sur ses propres campagnes (jamais une campagne d'un autre).
 */
const siennes = (req: Request) => ({ collecteur: new mongoose.Types.ObjectId(req.utilisateur!.id) });
const estAdmin = (req: Request) => req.utilisateur!.roles.includes('administrateur');
const estCollecteur = (req: Request) => req.utilisateur!.roles.includes('collecteur');

const introuvable = (res: Parameters<typeof repondreErreur>[0]) =>
  repondreErreur(res, 404, 'introuvable', 'Campagne introuvable');

/** À monter derrière exigerConnexion et exigerRole('collecteur', 'administrateur') ; le PATCH exige en plus le rôle collecteur. */
export function routesCampagnes(): Router {
  const routeur = Router();

  routeur.get('/', async (req, res, next) => {
    try {
      const filtre = estAdmin(req) && !estCollecteur(req) ? {} : { ...siennes(req), statut: { $in: ['preparee', 'en_cours'] } };
      const campagnes = await Campaign.find(filtre).populate<{ route: { nom: string } | null }>('route', 'nom').sort({ date: -1 }).lean();
      const liste: CampagneResume[] = campagnes.map((c) => ({
        id: String(c._id),
        routeNom: c.route?.nom ?? '(route supprimée)',
        sens: c.sens,
        date: c.date.toISOString(),
        pasPhotoKm: c.pasPhotoKm,
        statut: c.statut,
        vehicule: c.vehicule,
      }));
      res.json(liste);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id', async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const c = await Campaign.findOne({ _id: req.params.id, ...(estAdmin(req) ? {} : siennes(req)) })
        .populate<{ route: { _id: unknown; nom: string; classe: 'RN' | 'RR' | 'RL'; pkDebut: number; pkFin: number; trace: { type: 'LineString'; coordinates: [number, number][] } } | null }>('route')
        .lean();
      if (!c || !c.route) return introuvable(res);

      const detail: CampagneDetail = {
        campagne: {
          id: String(c._id),
          sens: c.sens,
          date: c.date.toISOString(),
          vehicule: c.vehicule,
          pasPhotoKm: c.pasPhotoKm,
          statut: c.statut,
        },
        route: {
          id: String(c.route._id),
          nom: c.route.nom,
          classe: c.route.classe,
          pkDebut: c.route.pkDebut,
          pkFin: c.route.pkFin,
          trace: { type: 'LineString', coordinates: c.route.trace.coordinates },
        },
        precisionMaxM: await lirePrecisionMaxM(),
      };
      res.json(detail);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.patch('/:id/statut', exigerRole('collecteur'), async (req, res, next) => {
    try {
      const vers = (req.body as { statut?: unknown } | undefined)?.statut;
      if (typeof vers !== 'string' || !STATUTS_CAMPAGNE.includes(vers as StatutCampagne)) {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', {
          statut: `Le statut doit valoir : ${STATUTS_CAMPAGNE.join(', ')}`,
        });
      }
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);

      const campagne = await Campaign.findOne({ _id: req.params.id, ...siennes(req) }).lean();
      if (!campagne) return introuvable(res);

      const refuser = () =>
        repondreErreur(res, 409, 'transition_interdite', `Une campagne « ${campagne.statut} » ne peut pas passer à « ${vers} »`, {
          de: campagne.statut,
          vers,
        });
      if (!transitionAutorisee(campagne.statut, vers as StatutCampagne)) return refuser();

      // Mise à jour conditionnelle : si quelqu'un a changé le statut entre-temps, on refuse plutôt que d'écraser.
      const modifiee = await Campaign.findOneAndUpdate({ _id: campagne._id, statut: campagne.statut }, { statut: vers }, { returnDocument: 'after' }).lean();
      if (!modifiee) return refuser();
      res.json({ id: String(modifiee._id), statut: modifiee.statut });
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
