import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './contexte';

/** Enveloppe des pages réservées : sans session, renvoie vers /connexion en retenant la page demandée. */
export function RouteProtegee() {
  const { utilisateur, chargement } = useAuth();
  const lieu = useLocation();

  if (chargement) return <p className="discret">Chargement…</p>;
  if (!utilisateur) return <Navigate to="/connexion" replace state={{ depuis: lieu }} />;
  return <Outlet />;
}
