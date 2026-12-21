import express, { type NextFunction, type Request, type Response } from 'express';
import { routesAccidents } from './accidents/routes';
import { routesTrafic } from './trafic/routes';
import { routesAnnotation } from './annotation/routes';
import type { ConfigAuth } from './auth/configuration';
import { exigerConnexion, exigerRole } from './auth/middleware';
import { routesAuth } from './auth/routes';
import { routesCampagnes } from './campagnes/routes';
import { config } from './config';
import { baseConnectee } from './db';
import { repondreErreur } from './erreurs';
import { routesParametres } from './parametres/routes';
import { routesPhotos } from './photos/routes';
import { routesSegments } from './segments/routes';
import { routesUtilisateurs } from './utilisateurs/routes';
import { routesVoies } from './voies/routes';

type Etat = 'ok' | 'indisponible';

export interface Dependances {
  /** Vérifie que le service IA répond (remplaçable dans les tests). */
  verifierIA: () => Promise<Etat>;
  /** Dossier des photos reçues (PHOTOS_DIR par défaut ; un dossier temporaire dans les tests). */
  photosDir?: string;
  /** Appelé après chaque photo enregistrée : réveille l'analyse par l'IA (US-205). */
  surPhotoRecue?: () => void;
}

export async function verifierIA(): Promise<Etat> {
  try {
    const reponse = await fetch(`${config.iaUrl}/health`, { signal: AbortSignal.timeout(2000) });
    return reponse.ok ? 'ok' : 'indisponible';
  } catch {
    return 'indisponible';
  }
}

/** Refuse la requête avec 503 tant que MongoDB n'est pas joignable. */
function exigerBase(_req: Request, res: Response, next: NextFunction) {
  if (!baseConnectee()) {
    repondreErreur(res, 503, 'base_indisponible', 'MongoDB est injoignable');
    return;
  }
  next();
}

/** POST /api/v1/routes et PATCH /api/v1/routes/:id : ces deux requêtes lisent leur corps elles-mêmes (limite à 2 Mo). */
function estEcritureRouteAvecTrace(req: Request): boolean {
  if (req.method === 'POST') return /^\/api\/v1\/routes\/?$/.test(req.path);
  if (req.method === 'PATCH') return /^\/api\/v1\/routes\/[^/]+\/?$/.test(req.path);
  return false;
}

export function createApp(auth: ConfigAuth, deps: Dependances = { verifierIA }) {
  const app = express();
  // Derrière nginx (réseau Docker), l'adresse du client est dans X-Forwarded-For : on ne fait confiance à cet
  // en-tête que s'il vient d'un réseau local ou privé. Un client qui joint l'API directement ne peut pas le falsifier.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  // Corps JSON limité à 1 Mo partout, sauf POST /routes et PATCH /routes/:id (tracés GeoJSON) : voir corpsRoute dans voies/routes.ts.
  const jsonGlobal = express.json({ limit: '1mb' });
  app.use((req, res, next) => (estEcritureRouteAvecTrace(req) ? next() : jsonGlobal(req, res, next)));

  const api = express.Router();
  // Rien de ce que répond l'API ne reste dans un cache. Les images ont leur propre règle (fichiers.ts).
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  api.get('/health', async (_req, res) => {
    res.json({
      api: 'ok',
      mongo: baseConnectee() ? 'ok' : 'indisponible',
      ia: await deps.verifierIA(),
      version: '0.1.0',
    });
  });

  api.use('/auth', exigerBase, routesAuth(auth));

  // Règle d'accès : chaque route est réservée aux rôles qui en ont besoin (docs/acces.md, apps/api/src/acces.test.ts).
  api.use('/users', exigerBase, exigerConnexion(auth), exigerRole('administrateur'), routesUtilisateurs());

  // Routes (US-103, US-104) : lecture pour tout utilisateur connecté, écriture pour l'administrateur (voir voies/routes.ts).
  api.use('/routes', exigerBase, exigerConnexion(auth), routesVoies());

  // Campagnes : le collecteur voit les siennes (US-106), les autres rôles les voient toutes (US-105, US-111).
  // Le rôle de chaque écriture est exigé route par route dans campagnes/routes.ts.
  const photosDir = deps.photosDir ?? config.photosDir;
  api.use('/campaigns', exigerBase, exigerConnexion(auth), routesCampagnes(photosDir, deps.surPhotoRecue));

  // Images des photos (US-111) : pour ceux qui parcourent la route.
  api.use('/photos', exigerBase, exigerConnexion(auth), exigerRole('valideur', 'consultant'), routesPhotos(photosDir));

  // Segments (US-206) : le valideur décide, le consultant lit (voir segments/routes.ts).
  api.use('/segments', exigerBase, exigerConnexion(auth), routesSegments());

  // Annotation des images d'entraînement (IA-201) : le valideur annote, l'administrateur exporte.
  api.use('/annotation', exigerBase, exigerConnexion(auth), routesAnnotation(photosDir));

  // Accidents (US-401, US-402) : saisie et import CSV.
  api.use('/accidents', exigerBase, exigerConnexion(auth), exigerRole('administrateur'), routesAccidents());

  // Paramètres du calcul (US-306), avec historique.
  // TMJA (US-403) : administrateur.
  api.use('/traffic', exigerBase, exigerConnexion(auth), exigerRole('administrateur'), routesTrafic());

  api.use('/parameters', exigerBase, exigerConnexion(auth), exigerRole('administrateur'), routesParametres());

  app.use('/api/v1', api);

  app.use((_req, res) => {
    repondreErreur(res, 404, 'introuvable', 'Route inconnue');
  });

  app.use((erreur: Error & { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    // JSON mal formé ou trop gros : la faute est du côté du client.
    if (erreur.type === 'entity.parse.failed') return repondreErreur(res, 400, 'requete_invalide', 'Le corps de la requête n’est pas du JSON valide');
    if (erreur.type === 'entity.too.large') return repondreErreur(res, 413, 'requete_trop_grande', 'Le corps de la requête est trop gros');
    console.error(erreur);
    repondreErreur(res, 500, 'erreur_interne', erreur.message);
  });

  return app;
}
