import { NavLink, Route, Routes } from 'react-router-dom';
import { Accueil } from './pages/Accueil';
import { TestPwa } from './pages/TestPwa';

export function App() {
  return (
    <>
      <header className="entete">
        <span className="marque">iRAP Médenine</span>
        <nav>
          <NavLink to="/" end>
            Accueil
          </NavLink>
          <NavLink to="/test-pwa">Test PWA</NavLink>
        </nav>
      </header>
      <main className="contenu">
        <Routes>
          <Route path="/" element={<Accueil />} />
          <Route path="/test-pwa" element={<TestPwa />} />
          <Route path="*" element={<p>Page introuvable.</p>} />
        </Routes>
      </main>
    </>
  );
}
