/**
 * Campagnes (US-105, US-106) : GET /campaigns, GET /campaigns/:id, POST /campaigns, PATCH /campaigns/:id,
 * PATCH /campaigns/:id/statut, DELETE /campaigns/:id, POST /campaigns/:id/photos (US-109, voir photos.ts)
 * GET /campaigns/:id/photos (US-111), GET /campaigns/:id/segments (US-206), POST /campaigns/:id/compute (US-301)
 * GET /campaigns/:id/stars (US-303), GET /campaigns/:id/worst (US-305) GET /campaigns/:id/stats (US-304) et GET /campaigns/:id/temps (US-212).
 */
import {
  CATEGORIES_USAGERS,
  STATUTS_CAMPAGNE,
  erreursEtendue,
  etendueCampagne,
  photosAttendues,
  transitionsPossibles,
  trierPhotos,
  verifierTroncons,
  type CampagneDetail,
  type CampagneGestion,
  type CampagneResume,
  type ClasseRoute,
  type PhotoCampagne,
  type ReponseCampagne,
  type SegmentsCampagne,
  type Sens,
  type StatutCampagne,
  type Troncon,
} from '@irap/shared';
import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import { exigerRole } from '../auth/middleware';
import { repondreErreur } from '../erreurs';
import { lireAvancementKm } from '../avancement/avancement';
import { trancher } from '../geo/pk';
import { Campaign, Photo, Route, Segment, User } from '../models';
import { calculerCampagne, lireCarte, lireEtatEtoiles, lirePires, lireStatistiques } from '../etoiles/calcul';
import { lireTemps } from '../temps/temps';
import { exigerSaCampagne, lireFormulaire, recevoirPhoto } from './photos';
import { listerSegments } from '../segments/segments';
import { lirePrecisionMaxM, lireSeuilConfiance } from './reglages';
import { lireAnalyse, lireCouverture, redecouper } from './segments';
import { validerCampagne, type Champs, type DonneesCampagne } from './validation';
import { listerValidables, validerGroupe } from '../segments/groupe';

/**
 * Règle d'accès (docs/acces.md) : l'administrateur gère, le collecteur collecte.
 * - Lecture d'une campagne : l'administrateur, le valideur et le consultant les voient toutes ; un compte qui n'a que
 *   le rôle collecteur, seulement les siennes (404 sinon).
 * - Liste : un administrateur SANS le rôle collecteur voit toutes les campagnes, avec leur avancement ; dès que le compte
 *   a le rôle collecteur, c'est par défaut la liste de l'écran de collecte (ses campagnes préparées ou en cours).
 *   `?vue=gestion` demande la liste de gestion à un administrateur, même s'il est aussi collecteur.
 *   `?vue=consultation` : toutes les campagnes déjà commencées, pour le valideur et le consultant (US-111). C'est aussi
 *   ce que reçoit par défaut un compte qui n'est ni administrateur ni collecteur.
 * - Photos d'une campagne : valideur et consultant. Segments à contrôler : valideur. Carte des étoiles, segments dangereux et statistiques : consultant.
 * - Création, modification, suppression : administrateur.
 * - Changement de statut : voir TRANSITIONS_STATUT (packages/shared) : le collecteur sur ses campagnes, l'administrateur
 *   pour rouvrir une collecte terminée.
 */
const siennes = (req: Request) => ({ collecteur: new mongoose.Types.ObjectId(req.utilisateur!.id) });
const estAdmin = (req: Request) => req.utilisateur!.roles.includes('administrateur');
const estCollecteur = (req: Request) => req.utilisateur!.roles.includes('collecteur');

const parcourt = (req: Request) => req.utilisateur!.roles.some((r) => r === 'valideur' || r === 'consultant');
const voitTout = (req: Request) => estAdmin(req) || parcourt(req);

const introuvable = (res: Parameters<typeof repondreErreur>[0]) => repondreErreur(res, 404, 'introuvable', 'Campagne introuvable');
const requeteInvalide = (res: Parameters<typeof repondreErreur>[0], champs: Champs) =>
  repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', champs);

const AVERTISSEMENT_TRONCONS =
  'Les tronçons de cette route sont incomplets : le calcul des étoiles aura besoin qu’ils couvrent toute la route.';

/** Les formes lues en base après populate (Mongoose type mal les documents peuplés : un seul endroit pour le dire). */
interface RouteLue {
  _id: mongoose.Types.ObjectId;
  nom: string;
  classe: ClasseRoute;
  pkDebut: number;
  pkFin: number;
  trace: { type: 'LineString'; coordinates: [number, number][] };
  troncons?: Troncon[];
}
interface CampagneLue {
  _id: mongoose.Types.ObjectId;
  route: RouteLue | null;
  collecteur: { _id: mongoose.Types.ObjectId; nom: string } | null;
  sens: Sens;
  pkDebut?: number | null;
  pkFin?: number | null;
  date: Date;
  vehicule: string;
  pasPhotoKm: number;
  statut: StatutCampagne;
}
const enCampagne = (doc: unknown) => doc as CampagneLue;

const tronconsComplets = (r: RouteLue) => verifierTroncons(r.pkDebut, r.pkFin, r.troncons ?? []).length === 0;
const attendues = (c: CampagneLue) => (c.route ? photosAttendues(etendueCampagne(c, c.route), c.pasPhotoKm) : 0);

/** Nombre de photos reçues par campagne. */
async function compterPhotos(ids: mongoose.Types.ObjectId[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const lignes = await Photo.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([
    { $match: { campagne: { $in: ids } } },
    { $group: { _id: '$campagne', n: { $sum: 1 } } },
  ]);
  return new Map(lignes.map((l) => [String(l._id), l.n]));
}

function versGestion(c: CampagneLue, photosRecues: number): CampagneGestion {
  return {
    ...etendueCampagne(c, c.route ?? { pkDebut: 0, pkFin: 0 }),
    id: String(c._id),
    routeId: c.route ? String(c.route._id) : '',
    routeNom: c.route?.nom ?? '(route supprimée)',
    sens: c.sens,
    date: c.date.toISOString(),
    pasPhotoKm: c.pasPhotoKm,
    statut: c.statut,
    vehicule: c.vehicule,
    collecteur: { id: c.collecteur ? String(c.collecteur._id) : '', nom: c.collecteur?.nom ?? '(compte supprimé)' },
    photosRecues,
    photosAttendues: attendues(c),
  };
}

function chargerPourGestion(filtre: Record<string, unknown>) {
  return Campaign.find(filtre)
    .populate('route', 'nom classe pkDebut pkFin trace troncons')
    .populate('collecteur', 'nom')
    .sort({ date: -1, createdAt: -1 })
    .lean();
}

async function reponseGestion(id: unknown, avertir: boolean): Promise<ReponseCampagne | null> {
  const [lue] = await chargerPourGestion({ _id: id });
  if (!lue) return null;
  const c = enCampagne(lue);
  const photos = await compterPhotos([c._id]);
  const reponse: ReponseCampagne = versGestion(c, photos.get(String(c._id)) ?? 0);
  if (avertir && c.route && !tronconsComplets(c.route)) reponse.avertissement = AVERTISSEMENT_TRONCONS;
  return reponse;
}

/** La route existe, et le collecteur est un compte actif qui a le rôle collecteur : sinon les champs fautifs. */
async function controlerReferences(donnees: { route?: string; collecteur?: string }): Promise<Champs | null> {
  const champs: Champs = {};
  if (donnees.route !== undefined && !(await Route.exists({ _id: donnees.route }))) champs.route = 'Cette route n’existe pas';
  if (donnees.collecteur !== undefined) {
    const compte = await User.findById(donnees.collecteur).select('actif roles').lean();
    if (!compte) champs.collecteur = 'Ce compte n’existe pas';
    else if (!compte.actif) champs.collecteur = 'Ce compte est désactivé';
    else if (!compte.roles.includes('collecteur')) champs.collecteur = 'Ce compte n’a pas le rôle collecteur';
  }
  return Object.keys(champs).length > 0 ? champs : null;
}

/**
 * Contrôle et complète les PK de la campagne avec ceux de sa route. Les PK non précisés gardent leur valeur actuelle,
 * ou prennent toute la route (création, ou changement de route). Renvoie les champs fautifs, sinon null.
 */
async function fixerEtendue(
  donnees: DonneesCampagne,
  actuelle?: { route: unknown; pkDebut?: number | null; pkFin?: number | null },
): Promise<Champs | null> {
  const changeRoute = donnees.route !== undefined && donnees.route !== String(actuelle?.route);
  if (!changeRoute && donnees.pkDebut === undefined && donnees.pkFin === undefined) return null;
  const route = await Route.findById(donnees.route ?? actuelle?.route).select('pkDebut pkFin').lean();
  if (!route) return { route: 'Cette route n’existe pas' };
  const base = changeRoute ? {} : { pkDebut: actuelle?.pkDebut, pkFin: actuelle?.pkFin };
  const etendue = etendueCampagne(
    { pkDebut: donnees.pkDebut ?? base.pkDebut, pkFin: donnees.pkFin ?? base.pkFin },
    route,
  );
  const erreurs = erreursEtendue(etendue, route);
  if (erreurs) return { ...erreurs };
  Object.assign(donnees, etendue);
  return null;
}

const FILTRES_LISTE = ['statut', 'route', 'collecteur', 'vue'] as const;

/** À monter derrière exigerConnexion : la lecture est filtrée selon le rôle, chaque écriture exige son propre rôle. */
export function routesCampagnes(photosDir: string, surPhotoRecue?: () => void): Router {
  const routeur = Router();
  const admin = exigerRole('administrateur');

  routeur.get('/', async (req, res, next) => {
    try {
      const { statut, route, collecteur, vue } = req.query;
      for (const cle of FILTRES_LISTE) {
        if (req.query[cle] !== undefined && typeof req.query[cle] !== 'string') return requeteInvalide(res, { [cle]: 'Une seule valeur est attendue' });
      }
      if (vue !== undefined && vue !== 'gestion' && vue !== 'consultation') return requeteInvalide(res, { vue: 'Une vue parmi : gestion, consultation' });
      if ((vue === 'gestion' && !estAdmin(req)) || (vue === 'consultation' && !parcourt(req))) {
        return repondreErreur(res, 403, 'interdit', "Vous n'avez pas le droit d'effectuer cette action");
      }

      if (vue === 'consultation' || (vue === undefined && !estAdmin(req) && !estCollecteur(req))) {
        const campagnes = (await chargerPourGestion({ statut: { $ne: 'preparee' } })).map(enCampagne);
        const photos = await compterPhotos(campagnes.map((c) => c._id));
        const liste: CampagneGestion[] = campagnes.map((c) => versGestion(c, photos.get(String(c._id)) ?? 0));
        return res.json(liste);
      }

      if (vue === 'gestion' || (estAdmin(req) && !estCollecteur(req))) {
        const filtre: Record<string, unknown> = {};
        const champs: Champs = {};
        if (statut !== undefined) {
          if ((STATUTS_CAMPAGNE as readonly string[]).includes(statut as string)) filtre.statut = statut;
          else champs.statut = `Un statut parmi : ${STATUTS_CAMPAGNE.join(', ')}`;
        }
        for (const [nom, valeur] of [['route', route], ['collecteur', collecteur]] as const) {
          if (valeur === undefined) continue;
          if (mongoose.isValidObjectId(valeur) && /^[0-9a-f]{24}$/i.test(valeur as string)) filtre[nom] = valeur;
          else champs[nom] = 'Un identifiant est attendu';
        }
        if (Object.keys(champs).length > 0) return requeteInvalide(res, champs);

        const campagnes = (await chargerPourGestion(filtre)).map(enCampagne);
        const photos = await compterPhotos(campagnes.map((c) => c._id));
        const liste: CampagneGestion[] = campagnes.map((c) => versGestion(c, photos.get(String(c._id)) ?? 0));
        return res.json(liste);
      }

      // Vue du collecteur (inchangée depuis US-106) : ses campagnes préparées ou en cours.
      const campagnes = await Campaign.find({ ...siennes(req), statut: { $in: ['preparee', 'en_cours'] } })
        .populate<{ route: { nom: string } | null }>('route', 'nom')
        .sort({ date: -1 })
        .lean();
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
      const [lue] = await chargerPourGestion({ _id: req.params.id, ...(voitTout(req) ? {} : siennes(req)) });
      const c = lue ? enCampagne(lue) : null;
      if (!c || !c.route) return introuvable(res);

      const photos = await compterPhotos([c._id]);
      const etendue = etendueCampagne(c, c.route);
      const detail: CampagneDetail = {
        campagne: {
          id: String(c._id),
          sens: c.sens,
          ...etendue,
          trace: trancher(c.route.trace, c.route, etendue.pkDebut, etendue.pkFin) ?? c.route.trace,
          date: c.date.toISOString(),
          vehicule: c.vehicule,
          pasPhotoKm: c.pasPhotoKm,
          statut: c.statut,
          collecteur: { id: c.collecteur ? String(c.collecteur._id) : '', nom: c.collecteur?.nom ?? '(compte supprimé)' },
        },
        route: {
          id: String(c.route._id),
          nom: c.route.nom,
          classe: c.route.classe,
          pkDebut: c.route.pkDebut,
          pkFin: c.route.pkFin,
          trace: { type: 'LineString', coordinates: c.route.trace.coordinates },
          tronconsComplets: tronconsComplets(c.route),
        },
        avancement: { photosRecues: photos.get(String(c._id)) ?? 0, photosAttendues: attendues(c) },
        couverture: await lireCouverture(c._id),
        analyse: await lireAnalyse(c._id),
        etoiles: await lireEtatEtoiles(c._id),
        transitionsPossibles: transitionsPossibles(c.statut, {
          roles: req.utilisateur!.roles,
          estSonCollecteur: c.collecteur !== null && String(c.collecteur._id) === req.utilisateur!.id,
        }),
        precisionMaxM: await lirePrecisionMaxM(),
      };
      res.json(detail);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/', admin, async (req, res, next) => {
    try {
      const verdict = validerCampagne(req.body, true);
      if ('champs' in verdict) return requeteInvalide(res, verdict.champs);
      const refus = await controlerReferences(verdict.donnees);
      if (refus) return requeteInvalide(res, refus);
      const refusPk = await fixerEtendue(verdict.donnees);
      if (refusPk) return requeteInvalide(res, refusPk);

      const creee = await Campaign.create({ ...verdict.donnees, statut: 'preparee' });
      try {
        await redecouper(creee._id);
      } catch (erreur) {
        // Pas de campagne sans segments : on annule tout, l'administrateur recommencera.
        await Segment.deleteMany({ campagne: creee._id });
        await Campaign.deleteOne({ _id: creee._id });
        throw erreur;
      }
      res.status(201).json(await reponseGestion(creee._id, true));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.patch('/:id', admin, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const campagne = await Campaign.findById(req.params.id).select('statut route pkDebut pkFin').lean();
      if (!campagne) return introuvable(res);

      const verdict = validerCampagne(req.body, false);
      if ('champs' in verdict) return requeteInvalide(res, verdict.champs);
      const autres = Object.keys(verdict.donnees).filter((cle) => cle !== 'vehicule');
      if (campagne.statut !== 'preparee' && autres.length > 0) {
        return repondreErreur(res, 409, 'campagne_demarree', `Une campagne « ${campagne.statut} » ne peut plus changer que de véhicule`, {
          statut: campagne.statut,
          champsRefuses: autres,
        });
      }
      const refus = await controlerReferences(verdict.donnees);
      if (refus) return requeteInvalide(res, refus);
      const refusPk = await fixerEtendue(verdict.donnees, campagne);
      if (refusPk) return requeteInvalide(res, refusPk);

      // Le statut est relu dans la condition : si la collecte a démarré entre-temps, on refuse plutôt que d'écraser.
      const filtre: Record<string, unknown> = autres.length > 0 ? { _id: campagne._id, statut: 'preparee' } : { _id: campagne._id };
      const modifiee = await Campaign.findOneAndUpdate(filtre, verdict.donnees, { returnDocument: 'after' }).lean();
      if (!modifiee) {
        return repondreErreur(res, 409, 'campagne_demarree', 'La collecte a démarré : la campagne ne peut plus changer que de véhicule', {
          champsRefuses: autres,
        });
      }
      // fixerEtendue remplit pkDebut dès que la route ou un PK change.
      if (verdict.donnees.route !== undefined || verdict.donnees.pkDebut !== undefined) await redecouper(modifiee._id);
      res.json(await reponseGestion(modifiee._id, verdict.donnees.route !== undefined));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.patch('/:id/statut', exigerRole('collecteur', 'administrateur'), async (req, res, next) => {
    try {
      const vers = (req.body as { statut?: unknown } | undefined)?.statut;
      if (typeof vers !== 'string' || !STATUTS_CAMPAGNE.includes(vers as StatutCampagne)) {
        return requeteInvalide(res, { statut: `Le statut doit valoir : ${STATUTS_CAMPAGNE.join(', ')}` });
      }
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);

      // Un collecteur n'atteint que ses campagnes (404 sinon) ; l'administrateur les atteint toutes.
      const campagne = await Campaign.findOne({ _id: req.params.id, ...(estAdmin(req) ? {} : siennes(req)) }).lean();
      if (!campagne) return introuvable(res);

      const possibles = transitionsPossibles(campagne.statut, {
        roles: req.utilisateur!.roles,
        estSonCollecteur: String(campagne.collecteur) === req.utilisateur!.id,
      });
      const refuser = () =>
        repondreErreur(res, 409, 'transition_interdite', `Une campagne « ${campagne.statut} » ne peut pas passer à « ${vers} »`, {
          de: campagne.statut,
          vers,
          possibles,
        });
      if (!possibles.includes(vers as StatutCampagne)) return refuser();

      // Mise à jour conditionnelle : si quelqu'un a changé le statut entre-temps, on refuse plutôt que d'écraser.
      const modifiee = await Campaign.findOneAndUpdate({ _id: campagne._id, statut: campagne.statut }, { statut: vers }, { returnDocument: 'after' }).lean();
      if (!modifiee) return refuser();
      res.json({ id: String(modifiee._id), statut: modifiee.statut });
    } catch (erreur) {
      next(erreur);
    }
  });

  // US-310 : kilomètres photographiés, validés et restants.
  routeur.get('/:id/progress', exigerRole('consultant'), async (req, res, next) => {
    try {
      const avancement = mongoose.isValidObjectId(req.params.id) ? await lireAvancementKm(new mongoose.Types.ObjectId(String(req.params.id))) : null;
      return avancement ? res.json(avancement) : introuvable(res);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id/photos', exigerRole('valideur', 'consultant'), async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const campagne = await Campaign.findById(req.params.id).select('sens').lean();
      if (!campagne) return introuvable(res);
      const photos = await Photo.find({ campagne: campagne._id })
        .select('position pk segment horsItineraire precisionM capDeg vitesseKmh prisLe')
        .populate<{ segment: { numero: number; pkDebut: number; pkFin: number } | null }>('segment', 'numero pkDebut pkFin')
        .lean();
      const liste: PhotoCampagne[] = photos.map((p) => ({
        id: String(p._id),
        lon: p.position.coordinates[0]!,
        lat: p.position.coordinates[1]!,
        pk: p.pk ?? null,
        segment: p.segment ? { numero: p.segment.numero, pkDebut: p.segment.pkDebut, pkFin: p.segment.pkFin } : null,
        horsItineraire: p.horsItineraire,
        precisionM: p.precisionM ?? null,
        capDeg: p.capDeg ?? null,
        vitesseKmh: p.vitesseKmh ?? null,
        prisLe: p.prisLe.toISOString(),
      }));
      res.json(trierPhotos(liste, campagne.sens));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id/segments', exigerRole('valideur'), async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const campagne = await Campaign.findById(req.params.id).select('sens').lean();
      if (!campagne) return introuvable(res);
      const reponse: SegmentsCampagne = {
        seuilConfiance: await lireSeuilConfiance(),
        segments: await listerSegments(campagne._id, campagne.sens, req.query.tous === '1'),
      };
      res.json(reponse);
    } catch (erreur) {
      next(erreur);
    }
  });

  // US-213 : les segments sans attribut « à contrôler », puis leur validation d'un coup.
  routeur.get('/:id/segments/validables', exigerRole('valideur'), async (req, res, next) => {
    try {
      const campagne = mongoose.isValidObjectId(req.params.id) ? await Campaign.findById(req.params.id).select('sens').lean() : null;
      if (!campagne) return introuvable(res);
      res.json(await listerValidables(campagne._id, campagne.sens));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/:id/segments/validate', exigerRole('valideur'), async (req, res, next) => {
    try {
      const demandes: unknown = req.body?.segments;
      const lisibles = Array.isArray(demandes) && demandes.length > 0 && demandes.length <= 500 && demandes.every((d) => typeof d?.id === 'string' && typeof d?.version === 'string');
      if (!lisibles) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { segments: 'De 1 à 500 segments, chacun avec id et version' });
      const campagne = mongoose.isValidObjectId(req.params.id) ? await Campaign.findById(req.params.id).select('sens statut').lean() : null;
      if (!campagne) return introuvable(res);
      if (campagne.statut !== 'en_cours' && campagne.statut !== 'terminee') {
        return repondreErreur(res, 409, 'campagne_fermee', 'On ne contrôle que les segments d’une campagne en cours ou terminée');
      }
      const auteur = new mongoose.Types.ObjectId(req.utilisateur!.id);
      const resultat = await validerGroupe(campagne._id, campagne.sens, demandes as { id: string; version: string }[], auteur);
      // Les validations sont enregistrées : un calcul raté se rattrape avec « Recalculer ».
      if (resultat.valides > 0) await calculerCampagne(campagne._id).catch((e: unknown) => console.error('[etoiles] calcul raté :', e));
      res.json(resultat);
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id/stars', exigerRole('consultant'), async (req, res, next) => {
    try {
      const campagne = mongoose.isValidObjectId(req.params.id) ? await Campaign.exists({ _id: req.params.id }) : null;
      if (!campagne) return introuvable(res);
      res.json(await lireCarte(new mongoose.Types.ObjectId(String(campagne._id))));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id/worst', exigerRole('consultant'), async (req, res, next) => {
    try {
      const categorie = CATEGORIES_USAGERS.find((c) => c === (req.query.category ?? 'occupants'));
      if (!categorie) return requeteInvalide(res, { category: `Une catégorie parmi : ${CATEGORIES_USAGERS.join(', ')}` });
      const campagne = mongoose.isValidObjectId(req.params.id) ? await Campaign.exists({ _id: req.params.id }) : null;
      if (!campagne) return introuvable(res);
      res.json(await lirePires(new mongoose.Types.ObjectId(String(campagne._id)), categorie));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id/stats', exigerRole('consultant'), async (req, res, next) => {
    try {
      const campagne = mongoose.isValidObjectId(req.params.id) ? await Campaign.exists({ _id: req.params.id }) : null;
      if (!campagne) return introuvable(res);
      res.json(await lireStatistiques(new mongoose.Types.ObjectId(String(campagne._id))));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/:id/temps', exigerRole('consultant'), async (req, res, next) => {
    try {
      const campagne = mongoose.isValidObjectId(req.params.id) ? await Campaign.exists({ _id: req.params.id }) : null;
      if (!campagne) return introuvable(res);
      res.json(await lireTemps(new mongoose.Types.ObjectId(String(campagne._id))));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/:id/compute', exigerRole('administrateur'), async (req, res, next) => {
    try {
      const campagne = mongoose.isValidObjectId(req.params.id) ? await Campaign.exists({ _id: req.params.id }) : null;
      if (!campagne) return introuvable(res);
      res.json(await calculerCampagne(new mongoose.Types.ObjectId(String(campagne._id))));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/:id/photos', exigerRole('collecteur'), exigerSaCampagne, lireFormulaire, recevoirPhoto(photosDir, surPhotoRecue));

  routeur.delete('/:id', admin, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable(res);
      const campagne = await Campaign.findById(req.params.id).select('statut').lean();
      if (!campagne) return introuvable(res);

      if (campagne.statut !== 'preparee') {
        return repondreErreur(res, 409, 'campagne_non_supprimable', `Une campagne « ${campagne.statut} » ne peut plus être supprimée`, {
          statut: campagne.statut,
        });
      }
      const photos = await Photo.countDocuments({ campagne: campagne._id });
      if (photos > 0) {
        return repondreErreur(res, 409, 'campagne_non_supprimable', 'Cette campagne a déjà des photos : elle ne peut plus être supprimée', { photos });
      }
      const supprimee = await Campaign.deleteOne({ _id: campagne._id, statut: 'preparee' });
      if (supprimee.deletedCount === 0) {
        return repondreErreur(res, 409, 'campagne_non_supprimable', 'La collecte a démarré : la campagne ne peut plus être supprimée');
      }
      await Segment.deleteMany({ campagne: campagne._id });
      res.status(204).end();
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}