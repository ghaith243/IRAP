/** Changement de mot de passe (US-102). S'ouvre de force après la connexion quand le mot de passe est temporaire. */
import { MOT_DE_PASSE_MAX, MOT_DE_PASSE_MIN, erreurMotDePasse } from '@irap/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErreurApi, appelApi } from '../api';
import { useAuth, type Utilisateur } from '../auth/contexte';
import { pageAccueilPour } from '../menu';

export function ChangerMotDePasse() {
  const { utilisateur, remplacerUtilisateur } = useAuth();
  const navigate = useNavigate();
  const [ancien, setAncien] = useState('');
  const [nouveau, setNouveau] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [champs, setChamps] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [fait, setFait] = useState(false);

  const forcer = utilisateur?.doitChangerMotDePasse === true;

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    const verifs: Record<string, string> = {};
    if (ancien === '') verifs.ancien = "L'ancien mot de passe est obligatoire";
    const refus = erreurMotDePasse(nouveau);
    if (refus) verifs.nouveau = refus;
    else if (nouveau === ancien) verifs.nouveau = "Le nouveau mot de passe doit différer de l'ancien";
    if (confirmation !== nouveau) verifs.confirmation = 'La confirmation ne correspond pas au nouveau mot de passe';
    setChamps(verifs);
    if (Object.keys(verifs).length > 0) return;

    setEnvoi(true);
    try {
      const r = await appelApi<{ utilisateur: Utilisateur }>('/auth/mot-de-passe', {
        methode: 'PATCH',
        corps: { ancien, nouveau },
      });
      remplacerUtilisateur(r.utilisateur);
      setFait(true);
      if (forcer) navigate(pageAccueilPour(r.utilisateur.roles), { replace: true });
      else {
        setAncien('');
        setNouveau('');
        setConfirmation('');
      }
    } catch (err) {
      if (err instanceof ErreurApi && err.details && typeof err.details === 'object') {
        setChamps(err.details as Record<string, string>);
      }
      setErreur(err instanceof ErreurApi ? err.message : 'Une erreur inattendue est survenue.');
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section className="connexion">
      <h1>Mot de passe</h1>
      {forcer && (
        <p className="alerte" role="status">
          Votre mot de passe est temporaire : choisissez le vôtre pour continuer.
        </p>
      )}
      <form onSubmit={soumettre} noValidate>
        <label htmlFor="ancien">{forcer ? 'Mot de passe temporaire reçu' : 'Ancien mot de passe'}</label>
        <input
          id="ancien"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={ancien}
          onChange={(e) => setAncien(e.target.value)}
        />
        {champs.ancien && <p className="alerte">{champs.ancien}</p>}

        <label htmlFor="nouveau">Nouveau mot de passe</label>
        <input
          id="nouveau"
          type="password"
          autoComplete="new-password"
          value={nouveau}
          onChange={(e) => setNouveau(e.target.value)}
        />
        <p className="discret">
          De {MOT_DE_PASSE_MIN} à {MOT_DE_PASSE_MAX} caractères.
        </p>
        {champs.nouveau && <p className="alerte">{champs.nouveau}</p>}

        <label htmlFor="confirmation">Confirmation</label>
        <input
          id="confirmation"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
        />
        {champs.confirmation && <p className="alerte">{champs.confirmation}</p>}

        {erreur && (
          <p className="alerte" role="alert">
            {erreur}
          </p>
        )}
        {fait && !forcer && (
          <p role="status">Mot de passe changé. Vos autres sessions ont été fermées.</p>
        )}
        <button type="submit" className="principal" disabled={envoi}>
          {envoi ? 'Enregistrement…' : 'Changer le mot de passe'}
        </button>
      </form>
    </section>
  );
}
