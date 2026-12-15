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
