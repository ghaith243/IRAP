import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ErreurApi } from '../api';
import { useAuth } from '../auth/contexte';
import { cheminDeRetour } from '../auth/retour';

export function Connexion() {
  const { utilisateur, chargement, connexion } = useAuth();
  const lieu = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const retour = cheminDeRetour((lieu.state as { depuis?: unknown } | null)?.depuis, utilisateur?.roles);

  if (!chargement && utilisateur) return <Navigate to={retour} replace />;

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      const connecte = await connexion(email, motDePasse);
      navigate(cheminDeRetour((lieu.state as { depuis?: unknown } | null)?.depuis, connecte.roles), { replace: true });
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : 'Une erreur inattendue est survenue.');
      setEnvoi(false);
    }
  }

  return (
    <section className="connexion">
      <h1>Connexion</h1>
      <form onSubmit={soumettre} noValidate>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label htmlFor="motDePasse">Mot de passe</label>
        <input
          id="motDePasse"
          name="motDePasse"
          type="password"
          autoComplete="current-password"
          required
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />
        {erreur && (
          <p className="alerte" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="principal" disabled={envoi || email.trim() === '' || motDePasse === ''}>
          {envoi ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </section>
  );
}
