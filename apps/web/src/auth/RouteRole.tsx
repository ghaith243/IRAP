import type { Role } from '@irap/shared';
import { Link, Outlet } from 'react-router-dom';
import { aUnRole } from './acces';
import { useAuth } from './contexte';

/** À placer sous RouteProtegee : réserve des pages à certains rôles. */
export function RouteRole({ roles }: { roles: readonly Role[] }) {
  const { utilisateur } = useAuth();
  if (!utilisateur || !aUnRole(utilisateur.roles, roles)) {
    return (
      <section>
        <h1>Accès refusé</h1>
        <p>Votre compte n'a pas le droit d'ouvrir cette page.</p>
        <p>
          <Link to="/">Retour à l'accueil</Link>
        </p>
      </section>
    );
  }
  return <Outlet />;
}
