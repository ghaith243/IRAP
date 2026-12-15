import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from './config';
import { baseConnectee } from './db';
import { Route } from './models';

type Etat = 'ok' | 'indisponible';

export interface Dependances {
  /** Vérifie que le service IA répond (remplaçable dans les tests). */
  verifierIA: () => Promise<Etat>;
}

async function verifierIA(): Promise<Etat> {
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
    res.status(503).json({ code: 'base_indisponible', message: 'MongoDB est injoignable', details: null });
    return;
  }
  next();
}

export function createApp(deps: Dependances = { verifierIA }) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();

  api.get('/health', async (_req, res) => {
    res.json({
      api: 'ok',
      mongo: baseConnectee() ? 'ok' : 'indisponible',
      ia: await deps.verifierIA(),
      version: '0.1.0',
    });
  });

  api.get('/routes', exigerBase, async (_req, res) => {
    const routes = await Route.find().sort({ nom: 1 }).lean();
    res.json(routes);
  });

  app.use('/api/v1', api);

  app.use((_req, res) => {
    res.status(404).json({ code: 'introuvable', message: 'Route inconnue', details: null });
  });

  app.use((erreur: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(erreur);
    res.status(500).json({ code: 'erreur_interne', message: erreur.message, details: null });
  });

  return app;
}
