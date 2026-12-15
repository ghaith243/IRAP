import type { Role } from '@irap/shared';

/** L'utilisateur a-t-il au moins un des rôles demandés ? */
export function aUnRole(roles: readonly Role[], voulus: readonly Role[]): boolean {
  return roles.some((r) => voulus.includes(r));
}

/** Page d'arrivée après la connexion : un utilisateur qui n'a que le rôle collecteur va directement à la collecte. */
export function pageAccueilPour(roles: readonly Role[]): string {
  return roles.length > 0 && roles.every((r) => r === 'collecteur') ? '/collecte' : '/';
}
