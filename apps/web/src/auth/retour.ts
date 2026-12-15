import type { Role } from '@irap/shared';
import { pageAccueilPour } from './acces';

/**
 * Page où renvoyer l'utilisateur après sa connexion : celle qu'il demandait, sinon sa page d'accueil
 * (voir pageAccueilPour). Seul un chemin interne est accepté (jamais une adresse extérieure).
 */
export function cheminDeRetour(depuis: unknown, roles: readonly Role[] = []): string {
  const parDefaut = pageAccueilPour(roles);
  const lieu = depuis as { pathname?: unknown; search?: unknown; hash?: unknown } | null | undefined;
  const pathname = typeof lieu?.pathname === 'string' ? lieu.pathname : '';
  if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname.startsWith('/connexion')) return parDefaut;
  const search = typeof lieu?.search === 'string' ? lieu.search : '';
  const hash = typeof lieu?.hash === 'string' ? lieu.hash : '';
  return `${pathname}${search}${hash}`;
}
