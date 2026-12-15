import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './contexte';

/**
 * Enveloppe des pages réservées : sans session, renvoie vers /connexion en retenant la page demandée ;
 * avec un mot de passe temporaire, ne laisse ouverte que la page qui permet de le changer.
 */
export function RouteProtegee() {
  const { utilisateur, chargement } = useAuth();
  const lieu = useLocation();

  if (chargement) return <p className="discret">Chargement…</p>;
  if (!utilisateur) return <Navigate to="/connexion" replace state={{ depuis: lieu }} />;
  if (utilisateur.doitChangerMotDePasse && lieu.pathname !== '/mot-de-passe') return <Navigate to="/mot-de-passe" replace />;
  return <Outlet />;
}
