import type { Role } from '@irap/shared';
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { aUnRole, pageAccueilPour } from './auth/acces';
import { useAuth } from './auth/contexte';
import { RouteProtegee } from './auth/RouteProtegee';
import { RouteRole } from './auth/RouteRole';
import { Accueil } from './pages/Accueil';
import { Collecte } from './pages/Collecte';
import { CollecteCampagne } from './pages/CollecteCampagne';
import { MesPhotos } from './pages/MesPhotos';
import { Connexion } from './pages/Connexion';
import { TestPwa } from './pages/TestPwa';

const ROLES_COLLECTE: Role[] = ['collecteur', 'administrateur'];

/** « / » : un collecteur seul est envoyé directement à la collecte. */
function PageAccueil() {
  const { utilisateur } = useAuth();
  const cible = pageAccueilPour(utilisateur?.roles ?? []);
  return cible === '/' ? <Accueil /> : <Navigate to={cible} replace />;
}

function Entete() {
  const { utilisateur, deconnexion } = useAuth();
  const navigate = useNavigate();

  async function quitter() {
    await deconnexion();
    navigate('/connexion', { replace: true });
  }

  return (
    <header className="entete">
      <span className="marque">iRAP Médenine</span>
      <nav>
        <NavLink to="/" end>
          Accueil
        </NavLink>
        {utilisateur && aUnRole(utilisateur.roles, ROLES_COLLECTE) && <NavLink to="/collecte">Collecte</NavLink>}
        <NavLink to="/test-pwa">Test PWA</NavLink>
      </nav>
      {utilisateur && (
        <div className="utilisateur">
          <span>
            {utilisateur.nom} <span className="roles">({utilisateur.roles.join(', ')})</span>
          </span>
          <button type="button" onClick={quitter}>
            Déconnexion
          </button>
        </div>
      )}
    </header>
  );
}

export function App() {
  return (
    <>
      <Entete />
      <main className="contenu">
        <Routes>
          {/* Pages publiques : la connexion, et le test de la caméra et du GPS sur téléphone (TS-03). */}
          <Route path="/connexion" element={<Connexion />} />
          <Route path="/test-pwa" element={<TestPwa />} />
          {/* Tout le reste exige d'être connecté. */}
          <Route element={<RouteProtegee />}>
            <Route path="/" element={<PageAccueil />} />
            <Route element={<RouteRole roles={ROLES_COLLECTE} />}>
              <Route path="/collecte" element={<Collecte />} />
              <Route path="/collecte/:id" element={<CollecteCampagne />} />
              <Route path="/collecte/:id/photos" element={<MesPhotos />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
