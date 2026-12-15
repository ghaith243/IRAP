import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useAuth } from './auth/contexte';
import { RouteProtegee } from './auth/RouteProtegee';
import { RouteRole } from './auth/RouteRole';
import { elementsVisibles } from './menu';
import { Accueil } from './pages/Accueil';
import { ChangerMotDePasse } from './pages/ChangerMotDePasse';
import { Connexion } from './pages/Connexion';
import { TestPwa } from './pages/TestPwa';
import { Comptes } from './pages/admin/Comptes';
import { FicheRoute } from './pages/admin/FicheRoute';
import { NouvelleRoute } from './pages/admin/NouvelleRoute';
import { Routes as PageRoutes } from './pages/admin/Routes';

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
        {/* Les entrées viennent de menu.ts : chacun ne voit que ce que ses rôles permettent. */}
        {elementsVisibles(utilisateur?.roles ?? null).map((e) => (
          <NavLink key={e.chemin} to={e.chemin} end={e.exact}>
            {e.libelle}
          </NavLink>
        ))}
      </nav>
      {utilisateur && (
        <div className="utilisateur">
          <span>
            {utilisateur.nom} <span className="roles">({utilisateur.roles.join(', ')})</span>
          </span>
          {!utilisateur.doitChangerMotDePasse && <NavLink to="/mot-de-passe">Mot de passe</NavLink>}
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
            <Route path="/mot-de-passe" element={<ChangerMotDePasse />} />
            {/* Chaque écran réservé est aussi refusé (pas seulement caché du menu) : voir menu.ts. */}
            <Route element={<RouteRole chemin="/admin/comptes" />}>
              <Route path="/admin/comptes" element={<Comptes />} />
            </Route>
            <Route element={<RouteRole chemin="/admin/routes" />}>
              <Route path="/admin/routes" element={<PageRoutes />} />
              <Route path="/admin/routes/nouvelle" element={<NouvelleRoute />} />
              <Route path="/admin/routes/:id" element={<FicheRoute />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
