/** Liste les routes réellement enregistrées dans l'application Express (pour acces.test.ts). */
import type { Express } from 'express';

export interface RouteEnregistree {
  methode: string;
  chemin: string;
}

interface CoucheExpress {
  rawPath?: string | string[];
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: CoucheExpress[] };
}

const recoller = (prefixe: string, chemin: string) => `${prefixe}${chemin === '/' ? '' : chemin}`.replace(/\/+$/, '') || '/';

function parcourir(couches: CoucheExpress[], prefixe: string, sortie: RouteEnregistree[]): void {
  for (const couche of couches) {
    if (couche.route) {
      for (const methode of Object.keys(couche.route.methods)) {
        sortie.push({ methode: methode.toUpperCase(), chemin: recoller(prefixe, couche.route.path) });
      }
    } else if (couche.handle?.stack) {
      const brut = couche.rawPath;
      const chemin = typeof brut === 'string' ? brut : '';
      parcourir(couche.handle.stack, recoller(prefixe, chemin), sortie);
    }
  }
}

export function listerRoutes(app: Express): RouteEnregistree[] {
  const sortie: RouteEnregistree[] = [];
  const racine = (app as unknown as { router: { stack: CoucheExpress[] } }).router;
  parcourir(racine.stack, '', sortie);
  return sortie;
}
