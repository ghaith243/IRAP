import type { Role } from '@irap/shared';
import { pageAccueilPour, peutOuvrir } from '../menu';

/**
 * Page où renvoyer l'utilisateur après sa connexion : celle qu'il demandait, sinon l'accueil.
 * Seul un chemin interne est accepté (jamais une adresse extérieure).
 */
export function cheminDeRetour(depuis: unknown): string {
  const lieu = depuis as { pathname?: unknown; search?: unknown; hash?: unknown } | null | undefined;
  const pathname = typeof lieu?.pathname === 'string' ? lieu.pathname : '';
  if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname.startsWith('/connexion')) return '/';
  const search = typeof lieu?.search === 'string' ? lieu.search : '';
  const hash = typeof lieu?.hash === 'string' ? lieu.hash : '';
  return `${pathname}${search}${hash}`;
}

/**
 * Où envoyer l'utilisateur qui vient de se connecter : changer son mot de passe temporaire d'abord, sinon la page
 * qu'il demandait si ses rôles la lui ouvrent, sinon sa page d'arrivée (menu.ts). Quand on change de compte, la page du
 * compte précédent ne donne donc plus « Accès refusé ».
 */
export function destinationApresConnexion(depuis: unknown, utilisateur: { roles: readonly Role[]; doitChangerMotDePasse: boolean }): string {
  if (utilisateur.doitChangerMotDePasse) return '/mot-de-passe';
  const demandee = cheminDeRetour(depuis);
  const ouverte = demandee !== '/' && peutOuvrir(demandee.split(/[?#]/)[0]!, utilisateur.roles);
  return ouverte ? demandee : pageAccueilPour(utilisateur.roles);
}
