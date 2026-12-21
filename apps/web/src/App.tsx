import { useState } from 'react';
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useAuth } from './auth/contexte';
import { RouteProtegee } from './auth/RouteProtegee';
import { RouteRole } from './auth/RouteRole';
import { elementsVisibles } from './menu';
import { Annotation } from './pages/Annotation';
import { Accueil } from './pages/Accueil';
import { ChangerMotDePasse } from './pages/ChangerMotDePasse';
import { Collecte } from './pages/Collecte';
import { CollecteCampagne } from './pages/CollecteCampagne';
import { CarteDesEtoiles } from './pages/CarteDesEtoiles';
import { Connexion } from './pages/Connexion';
import { MesPhotos } from './pages/MesPhotos';
import { CampagnesPhotos } from './pages/CampagnesPhotos';
import { Risque } from './pages/Risque';
import { TestPwa } from './pages/TestPwa';
import { Validation } from './pages/Validation';
import { Visionneuse } from './pages/Visionneuse';
import { Accidents } from './pages/admin/Accidents';
import { Campagnes } from './pages/admin/Campagnes';
import { Comptes } from './pages/admin/Comptes';
import { FicheCampagne } from './pages/admin/FicheCampagne';
import { FicheRoute } from './pages/admin/FicheRoute';
import { NouvelleCampagne } from './pages/admin/NouvelleCampagne';
import { NouvelleRoute } from './pages/admin/NouvelleRoute';
import { Parametres } from './pages/admin/Parametres';
import { Routes as PageRoutes } from './pages/admin/Routes';

function Entete() {
  const { utilisateur, deconnexion } = useAuth();
  const navigate = useNavigate();
  // Sous 700 px, le menu se replie derrière le bouton ☰ (voir styles.css).
  const [ouvert, setOuvert] = useState(false);

  async function quitter() {
    setOuvert(false);
    await deconnexion();
    navigate('/connexion', { replace: true });
  }

  return (
    <header className="entete">
      <span className="marque">iRAP Médenine</span>
      <button
        type="button"
        className="menu-bouton"
        aria-label="Menu"
        aria-expanded={ouvert}
        aria-controls="menu-principal"
        onClick={() => setOuvert((o) => !o)}
      >
        ☰
      </button>
      <nav id="menu-principal" className={ouvert ? 'ouvert' : undefined}>
        {/* Les entrées viennent de menu.ts : chacun ne voit que ce que ses rôles permettent. */}
        {elementsVisibles(utilisateur?.roles ?? null).map((e) => (
          <NavLink key={e.chemin} to={e.chemin} end={e.exact} onClick={() => setOuvert(false)}>
            {e.libelle}
          </NavLink>
        ))}
        {utilisateur && !utilisateur.doitChangerMotDePasse && (
          <NavLink to="/mot-de-passe" className="lien-mobile" onClick={() => setOuvert(false)}>
            Mot de passe
          </NavLink>
        )}
      </nav>
      {utilisateur && (
        <div className="utilisateur">
          <span className="nom-utilisateur">
            {utilisateur.nom} <span className="roles">({utilisateur.roles.join(', ')})</span>
          </span>
          {!utilisateur.doitChangerMotDePasse && (
            <NavLink to="/mot-de-passe" className="lien-bureau">
              Mot de passe
            </NavLink>
          )}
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
            <Route element={<RouteRole chemin="/admin/campagnes" />}>
              <Route path="/admin/campagnes" element={<Campagnes />} />
              <Route path="/admin/campagnes/nouvelle" element={<NouvelleCampagne />} />
              <Route path="/admin/campagnes/:id" element={<FicheCampagne />} />
            </Route>
            <Route element={<RouteRole chemin="/admin/accidents" />}>
              <Route path="/admin/accidents" element={<Accidents />} />
            </Route>
            <Route element={<RouteRole chemin="/admin/parametres" />}>
              <Route path="/admin/parametres" element={<Parametres />} />
            </Route>
            <Route element={<RouteRole chemin="/photos" />}>
              <Route path="/photos" element={<CampagnesPhotos />} />
              <Route path="/photos/:id" element={<Visionneuse />} />
            </Route>
            <Route element={<RouteRole chemin="/etoiles" />}>
              <Route path="/etoiles" element={<CampagnesPhotos titre="Étoiles des campagnes" chemin="/etoiles" />} />
              <Route path="/etoiles/:id" element={<CarteDesEtoiles />} />
            </Route>
            <Route element={<RouteRole chemin="/risque" />}>
              <Route path="/risque" element={<Risque />} />
            </Route>
            <Route element={<RouteRole chemin="/validation" />}>
              <Route path="/validation" element={<CampagnesPhotos titre="Campagnes à valider" chemin="/validation" />} />
              <Route path="/validation/:id" element={<Validation />} />
            </Route>
            <Route element={<RouteRole chemin="/annotation" />}>
              <Route path="/annotation" element={<Annotation />} />
            </Route>
            {/* Collecte (US-106) : collecteur seulement. Un administrateur sans ce rôle reçoit « Accès refusé ». */}
            <Route element={<RouteRole chemin="/collecte" />}>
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
