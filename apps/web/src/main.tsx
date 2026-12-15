import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { FournisseurAuth } from './auth/FournisseurAuth';
import { modeSimulation } from './collecte/fabrique';
import './styles.css';

// Le paramètre ?simulation=1 se lit dès le chargement : il survit ainsi à la connexion et à la navigation.
// Sans effet en production (la fonction répond toujours non).
modeSimulation();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <FournisseurAuth>
        <App />
      </FournisseurAuth>
    </BrowserRouter>
  </StrictMode>,
);
