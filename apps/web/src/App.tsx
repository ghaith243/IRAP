import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useAuth } from './auth/contexte';
import { RouteProtegee } from './auth/RouteProtegee';
import { Accueil } from './pages/Accueil';
import { Connexion } from './pages/Connexion';
import { TestPwa } from './pages/TestPwa';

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
            <Route path="/" element={<Accueil />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
