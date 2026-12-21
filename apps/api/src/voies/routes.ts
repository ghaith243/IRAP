/**
 * Routes (US-103) et leurs tronçons (US-104) : GET /routes, GET /routes/:id, POST, PATCH, DELETE, PUT /:id/troncons.
 * Lecture pour tout utilisateur connecté (exigerConnexion, dans app.ts) ; écriture réservée à l'administrateur.
 * GET /routes/:id/sections?debut=&fin= (US-404 à US-410) : administrateur et consultant.
 */
import {
  ECART_LONGUEUR_MAX,
  avertissementPeriode,
  classerSections,
  decouperSections,
  etoilesDeSection,
  ecartLongueur,
  lirePeriode,
  mesurerRisque,
  rattacherAccidents,
  statistiquesAccidents,
  verifierTroncons,
  type LigneGeoJSON,
  type RouteDetail,
  type Periode,
  type RouteResume,
  type SectionsRoute,
  type Troncon,
} from '@irap/shared';
import express, { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { exigerRole } from '../auth/middleware';
import { repondreErreur } from '../erreurs';
import { longueurKm, trancher } from '../geo/pk';
import { Accident, Campaign, Route, Segment, Trafic } from '../models';
import { lireValeurs } from '../parametres/parametres';
import { lireTroncons, validerRoute } from './validation';

const arrondi = (x: number, decimales: number) => Math.round(x * 10 ** decimales) / 10 ** decimales;
const AVERTISSEMENT_ETOILES = 'Les étoiles déjà calculées devront être recalculées.';

interface RouteBase {
  _id: unknown;
  nom: string;
  classe: string;
  pkDebut: number;
  pkFin: number;
  trace: LigneGeoJSON;
  troncons?: readonly Troncon[] | null;
  demo?: boolean | null;
}

function problemesDe(r: RouteBase): string[] {
  return verifierTroncons(r.pkDebut, r.pkFin, r.troncons ?? []);
}

function versResume(r: RouteBase, nbCampagnes: number, avecTrace: boolean): RouteResume {
  return {
    id: String(r._id),
    nom: r.nom,
    classe: r.classe as RouteResume['classe'],
    pkDebut: r.pkDebut,
    pkFin: r.pkFin,
    longueurTraceKm: arrondi(longueurKm(r.trace), 3),
    nbTroncons: r.troncons?.length ?? 0,
    tronconsComplets: problemesDe(r).length === 0,
    nbCampagnes,
    demo: r.demo === true,
    ...(avecTrace ? { trace: { type: 'LineString', coordinates: r.trace.coordinates } } : {}),
  };
}

function versDetail(r: RouteBase, nbCampagnes: number): RouteDetail {
  const longueur = longueurKm(r.trace);
  const troncons = [...(r.troncons ?? [])]
    .sort((a, b) => a.pkDebut - b.pkDebut || a.pkFin - b.pkFin)
    .map((t) => ({
      pkDebut: t.pkDebut,
      pkFin: t.pkFin,
      vitesseLimite: t.vitesseLimite,
      pietonsAttendus: t.pietonsAttendus === true,
      cyclistesAttendus: t.cyclistesAttendus === true,
      geometrie: trancher(r.trace, r, t.pkDebut, t.pkFin),
    }));
  return {
    ...versResume(r, nbCampagnes, false),
    trace: { type: 'LineString', coordinates: r.trace.coordinates },
    troncons,
    ecartLongueur: arrondi(ecartLongueur(longueur, r.pkDebut, r.pkFin), 4),
    problemesTroncons: problemesDe(r),
  };
}

/** 400 si la longueur du tracé s'écarte de plus de 2 % de l'étendue des PK : le même contrôle que « npm run import-trace ». */
function refusLongueur(res: Response, trace: LigneGeoJSON, pkDebut: number, pkFin: number): boolean {
  const longueur = longueurKm(trace);
  const ecart = ecartLongueur(longueur, pkDebut, pkFin);
  if (ecart <= ECART_LONGUEUR_MAX) return false;
  repondreErreur(
    res,
    400,
    'longueur_incoherente',
    `La longueur du tracé (${arrondi(longueur, 3)} km) s'écarte de ${arrondi(ecart * 100, 1)} % de la longueur attendue (${arrondi(pkFin - pkDebut, 3)} km) : plus de ${ECART_LONGUEUR_MAX * 100} % de différence`,
    { longueurTraceKm: arrondi(longueur, 3), longueurAttendueKm: arrondi(pkFin - pkDebut, 3), ecart: arrondi(ecart, 4) },
  );
  return true;
}

/** Les types de Mongoose (tableaux de sous-documents) ne se laissent pas affecter à nos formes simples : un seul point de conversion. */
const enRoute = (doc: unknown) => doc as RouteBase;

const erreurDoublon = (e: unknown) => (e as { code?: number } | null)?.code === 11000;
const reponseNomPris = (res: Response) =>
  repondreErreur(res, 409, 'nom_deja_utilise', 'Une route porte déjà ce nom', { nom: 'Ce nom est déjà utilisé' });
const reponseCampagnes = (res: Response, nb: number, action: string) =>
  repondreErreur(res, 409, 'route_avec_campagnes', `${action} : ${nb} campagne${nb > 1 ? 's existent' : ' existe'} sur cette route`, { nbCampagnes: nb });
const reponseAccidents = (res: Response, nb: number, action: string) =>
  repondreErreur(res, 409, 'route_avec_accidents', `${action} : ${nb} accident${nb > 1 ? 's' : ''} sur cette route`, { nbAccidents: nb });
const introuvable = (res: Response) => repondreErreur(res, 404, 'introuvable', 'Route introuvable');

export function routesVoies(): Router {
  const routeur = Router();
  const admin = exigerRole('administrateur');
  // Seules ces deux écritures reçoivent un tracé : 2 Mo (le reste de l'API est limité à 1 Mo, voir app.ts).
  // Le corps n'est lu qu'après le contrôle du rôle.
  const corpsRoute = express.json({ limit: '2mb' });

  async function charger(id: unknown) {
    if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) return null;
    return Route.findById(id).lean();
  }

  routeur.get('/', async (req, res, next) => {
    try {
      const routes = await Route.find().sort({ nom: 1 }).lean();
      const comptes = await Campaign.aggregate<{ _id: unknown; n: number }>([{ $group: { _id: '$route', n: { $sum: 1 } } }]);
      const parRoute = new Map(comptes.map((c) => [String(c._id), c.n]));
      const avecTrace = req.query.trace === '1';
      res.json(routes.map((r) => versResume(enRoute(r), parRoute.get(String(r._id)) ?? 0, avecTrace)));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id', async (req, res, next) => {
    try {
      const route = await charger(req.params.id);
      if (!route) return introuvable(res);
      res.json(versDetail(enRoute(route), await Campaign.countDocuments({ route: route._id })));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/', admin, corpsRoute, async (req, res, next) => {
    try {
      const verdict = validerRoute(req.body, true);
      if ('champs' in verdict) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', verdict.champs);
      const { nom, classe, pkDebut, pkFin, trace } = verdict.donnees as Required<typeof verdict.donnees>;
      if (refusLongueur(res, trace, pkDebut, pkFin)) return;

      if (await Route.exists({ nom })) return reponseNomPris(res);
      try {
        const creee = await Route.create({ nom, classe, pkDebut, pkFin, trace, troncons: [] });
        res.status(201).json(versDetail(enRoute(creee.toObject()), 0));
      } catch (e) {
        if (erreurDoublon(e)) return reponseNomPris(res);
        throw e;
      }
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.patch('/:id', admin, corpsRoute, async (req, res, next) => {
    try {
      const route = await charger(req.params.id);
      if (!route) return introuvable(res);
      const verdict = validerRoute(req.body, false);
      if ('champs' in verdict) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', verdict.champs);
      const d = verdict.donnees;

      const nbCampagnes = await Campaign.countDocuments({ route: route._id });
      const touche = d.trace !== undefined || d.pkDebut !== undefined || d.pkFin !== undefined;
      if (touche && nbCampagnes > 0) return reponseCampagnes(res, nbCampagnes, 'Le tracé et les PK ne sont plus modifiables');

      const pkDebut = d.pkDebut ?? route.pkDebut;
      const pkFin = d.pkFin ?? route.pkFin;
      const trace = d.trace ?? enRoute(route).trace;
      if (pkFin <= pkDebut) {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { pkFin: 'Le PK de fin doit être supérieur au PK de début' });
      }
      if (touche && refusLongueur(res, trace, pkDebut, pkFin)) return;
      const horsRoute = touche ? await Accident.countDocuments({ route: route._id, $or: [{ pk: { $lt: pkDebut } }, { pk: { $gt: pkFin } }] }) : 0;
      if (horsRoute > 0) return reponseAccidents(res, horsRoute, 'Avec ces PK, des accidents seraient hors de la route');
      const traficHors = touche
        ? await Trafic.countDocuments({ route: route._id, pkDebut: { $ne: null }, $or: [{ pkDebut: { $lt: pkDebut } }, { pkFin: { $gt: pkFin } }] })
        : 0;
      if (traficHors > 0) {
        return repondreErreur(res, 409, 'route_avec_trafic', `Avec ces PK, ${traficHors} mesure${traficHors > 1 ? 's' : ''} de TMJA serai${traficHors > 1 ? 'en' : ''}t hors de la route`, {
          nbTrafic: traficHors,
        });
      }

      try {
        const apres = await Route.findByIdAndUpdate(
          route._id,
          { $set: d },
          { returnDocument: 'after', runValidators: true },
        ).lean();
        if (!apres) return introuvable(res);
        res.json(versDetail(enRoute(apres), nbCampagnes));
      } catch (e) {
        if (erreurDoublon(e)) return reponseNomPris(res);
        throw e;
      }
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.delete('/:id', admin, async (req, res, next) => {
    try {
      const route = await charger(req.params.id);
      if (!route) return introuvable(res);
      const nbCampagnes = await Campaign.countDocuments({ route: route._id });
      if (nbCampagnes > 0) return reponseCampagnes(res, nbCampagnes, 'La route ne peut pas être supprimée');
      const nbAccidents = await Accident.countDocuments({ route: route._id });
      if (nbAccidents > 0) return reponseAccidents(res, nbAccidents, 'La route ne peut pas être supprimée');
      // Les tronçons sont intégrés à la route : ils partent avec elle, comme ses mesures de TMJA.
      await Route.deleteOne({ _id: route._id });
      await Trafic.deleteMany({ route: route._id });
      res.status(204).end();
    } catch (erreur) {
      next(erreur);
    }
  });

  // Sections d'analyse du risque et leurs accidents (US-404) : administrateur et consultant.
  routeur.get('/:id/sections', exigerRole('administrateur', 'consultant'), async (req, res, next) => {
    try {
      const route = await charger(req.params.id);
      if (!route) return introuvable(res);
      // Période (US-405) : les deux années, ou aucune (alors de la première à la dernière année d'accident).
      const { debut, fin } = req.query;
      let demandee: Periode | null = null;
      if (debut !== undefined || fin !== undefined) {
        const lue = lirePeriode(debut, fin);
        if ('champs' in lue) return repondreErreur(res, 400, 'requete_invalide', 'Période invalide', lue.champs);
        demandee = lue.periode;
      }
      const [valeurs, tous, trafic] = await Promise.all([
        lireValeurs(),
        Accident.find({ route: route._id }).select('pk gravite usager date source').lean(),
        Trafic.find({ route: route._id }).select('tmja annee pkDebut pkFin source').lean(),
      ]);
      const annees = tous.map((a) => a.date.getUTCFullYear());
      const anneesAccidents = annees.length > 0 ? { min: Math.min(...annees), max: Math.max(...annees) } : null;
      const periode: Periode | null =
        demandee ?? (anneesAccidents ? { debut: anneesAccidents.min, fin: anneesAccidents.max, nbAnnees: anneesAccidents.max - anneesAccidents.min + 1 } : null);
      const accidents = periode ? tous.filter((a) => a.date.getUTCFullYear() >= periode.debut && a.date.getUTCFullYear() <= periode.fin) : [];
      const longueur = valeurs['risque.longueur_section_km'] as number;
      // Découpage calculé à chaque lecture : une nouvelle longueur redécoupe et rattache tout de suite.
      const rattache = rattacherAccidents(decouperSections(route, longueur), accidents);
      // Densité et risque rapporté au trafic (US-406), avec le TMJA retenu pour chaque section et la période.
      const mesurees = mesurerRisque(
        rattache.sections,
        periode,
        trafic.map((t) => ({ tmja: t.tmja, annee: t.annee, pkDebut: t.pkDebut ?? null, pkFin: t.pkFin ?? null })),
      );
      // Niveaux de risque (US-407) : bornes lues dans les paramètres, modifiables et historisées.
      const bornes = { densite: valeurs['niveaux.densite'] as number[], risqueTrafic: valeurs['niveaux.risque_trafic'] as number[] };
      // Portion du tracé de chaque section, pour la carte du risque (US-408).
      // Étoiles des sections (US-410) : celles de la campagne la plus récente de la route qui a des étoiles calculées.
      const campagnesNotees = await Segment.distinct('campagne', { calculeLe: { $ne: null } });
      const campagne = await Campaign.findOne({ route: route._id, _id: { $in: campagnesNotees } })
        .sort({ date: -1, _id: -1 })
        .select('date sens')
        .lean();
      const segments = campagne
        ? (await Segment.find({ campagne: campagne._id }).select('pkDebut pkFin calculeLe resultats.occupants.etoiles').lean()).map((g) => ({
            pkDebut: g.pkDebut,
            pkFin: g.pkFin,
            occupants: g.calculeLe ? ((g.resultats as { occupants?: { etoiles?: number | null } } | null)?.occupants?.etoiles ?? null) : null,
          }))
        : [];
      const { trace } = enRoute(route);
      const sections = classerSections(mesurees, bornes).map((s) => ({
        ...s,
        geometrie: trancher(trace, route, s.pkDebut, s.pkFin),
        etoiles: etoilesDeSection(s, segments),
      }));
      const reponse: SectionsRoute = {
        route: { id: String(route._id), nom: route.nom, pkDebut: route.pkDebut, pkFin: route.pkFin },
        longueurKm: longueur,
        bornes,
        periode,
        anneesAccidents,
        avertissement: avertissementPeriode(periode),
        sections,
        campagneEtoiles: campagne ? { id: String(campagne._id), date: campagne.date.toISOString().slice(0, 10), sens: campagne.sens } : null,
        statistiques: statistiquesAccidents(
          accidents.map((a) => ({ annee: a.date.getUTCFullYear(), gravite: a.gravite, usager: a.usager })),
          periode,
        ),
        fictif: { accidents: accidents.filter((a) => a.source === 'fictif').length, trafic: trafic.some((t) => t.source === 'fictif') },
        sansTmja: periode ? sections.filter((s) => s.tmja === null).length : 0,
        horsRoute: rattache.horsRoute,
      };
      res.json(reponse);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.put('/:id/troncons', admin, async (req, res, next) => {
    try {
      const route = await charger(req.params.id);
      if (!route) return introuvable(res);
      const lus = lireTroncons(req.body);
      if ('champs' in lus) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', lus.champs);

      const problemes = verifierTroncons(route.pkDebut, route.pkFin, lus.troncons);
      if (problemes.length > 0) {
        return repondreErreur(res, 400, 'troncons_invalides', 'Les tronçons ne couvrent pas correctement la route', { problemes });
      }

      const apres = await Route.findByIdAndUpdate(route._id, { $set: { troncons: lus.troncons } }, { returnDocument: 'after', runValidators: true }).lean();
      if (!apres) return introuvable(res);
      const nbCampagnes = await Campaign.countDocuments({ route: route._id });
      res.json({ ...versDetail(enRoute(apres), nbCampagnes), ...(nbCampagnes > 0 ? { avertissement: AVERTISSEMENT_ETOILES } : {}) });
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
