/** Administration des comptes (US-102) : liste filtrable, création, modification, activation, réinitialisation. */
import { ROLES, type CompteUtilisateur, type CorpsModificationCompte, type CorpsNouveauCompte, type Role } from '@irap/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErreurApi, appelApi } from '../../api';
import { useAuth } from '../../auth/contexte';
import { genererMotDePasse } from '../../comptes/generer';

const LIBELLE_ROLE: Record<Role, string> = {
  administrateur: 'Administrateur',
  collecteur: 'Collecteur',
  valideur: 'Valideur',
  consultant: 'Consultant',
};

/** Le message de l'API, avec le détail champ par champ s'il y en a. */
function messageErreur(e: unknown): string {
  if (!(e instanceof ErreurApi)) return 'Une erreur inattendue est survenue.';
  const details = e.details && typeof e.details === 'object' ? Object.values(e.details as Record<string, string>) : [];
  return details.length > 0 ? `${e.message} : ${details.join(' ; ')}` : e.message;
}

const dateFr = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR') : 'jamais');

interface MotDePasseAffiche {
  nom: string;
  email: string;
  motDePasse: string;
}

/** Le mot de passe temporaire, montré une seule fois : l'administrateur le transmet à la personne. */
function EncartMotDePasse({ info, fermer }: { info: MotDePasseAffiche; fermer: () => void }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await navigator.clipboard.writeText(info.motDePasse);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  }
  return (
    <div className="mdp-affiche" role="status">
      <p>
        Mot de passe temporaire de <strong>{info.nom}</strong> ({info.email}) :
      </p>
      <p>
        <code data-testid="mot-de-passe-temporaire">{info.motDePasse}</code>{' '}
        <button type="button" onClick={copier}>
          {copie ? 'Copié' : 'Copier'}
        </button>
      </p>
      <p className="discret">
        Il ne sera plus affiché : transmettez-le maintenant. La personne devra en choisir un nouveau à sa première connexion.
      </p>
      <button type="button" onClick={fermer}>
        J'ai transmis le mot de passe
      </button>
    </div>
  );
}

function ChoixRoles({ valeur, onChange }: { valeur: Role[]; onChange: (r: Role[]) => void }) {
  return (
    <fieldset className="roles-choix">
      <legend>Rôles</legend>
      {ROLES.map((r) => (
        <label key={r}>
          <input
            type="checkbox"
            checked={valeur.includes(r)}
            onChange={(e) => onChange(e.target.checked ? [...valeur, r] : valeur.filter((x) => x !== r))}
          />
          {LIBELLE_ROLE[r]}
        </label>
      ))}
    </fieldset>
  );
}

function FormulaireCompte({
  compte,
  annuler,
  termine,
}: {
  compte?: CompteUtilisateur;
  annuler: () => void;
  termine: (resultat: { compte: CompteUtilisateur; motDePasse?: string }) => void;
}) {
  const [nom, setNom] = useState(compte?.nom ?? '');
  const [email, setEmail] = useState(compte?.email ?? '');
  const [roles, setRoles] = useState<Role[]>(compte?.roles ?? []);
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      if (compte) {
        const corps: CorpsModificationCompte = { nom, email, roles };
        termine({ compte: await appelApi<CompteUtilisateur>(`/users/${compte.id}`, { methode: 'PATCH', corps }) });
      } else {
        const corps: CorpsNouveauCompte = { nom, email, roles, motDePasseTemporaire: motDePasse };
        termine({ compte: await appelApi<CompteUtilisateur>('/users', { methode: 'POST', corps }), motDePasse });
      }
    } catch (err) {
      setErreur(messageErreur(err));
      setEnvoi(false);
    }
  }

  return (
    <form className="formulaire-compte" onSubmit={soumettre} noValidate aria-label={compte ? 'Modifier le compte' : 'Nouveau compte'}>
      <h2>{compte ? `Modifier ${compte.nom}` : 'Nouveau compte'}</h2>
      <label htmlFor="compte-nom">Nom</label>
      <input id="compte-nom" value={nom} onChange={(e) => setNom(e.target.value)} autoFocus />
      <label htmlFor="compte-email">Email</label>
      <input id="compte-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <ChoixRoles valeur={roles} onChange={setRoles} />
      {!compte && (
        <>
          <label htmlFor="compte-mdp">Mot de passe temporaire</label>
          <div className="champ-mdp">
            <input id="compte-mdp" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} autoComplete="off" />
            <button type="button" onClick={() => setMotDePasse(genererMotDePasse())}>
              Générer
            </button>
          </div>
          <p className="discret">De 8 à 72 caractères. La personne devra le changer à sa première connexion.</p>
        </>
      )}
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      <div className="boutons-ligne">
        <button type="submit" className="principal" disabled={envoi}>
          {envoi ? 'Enregistrement…' : compte ? 'Enregistrer' : 'Créer le compte'}
        </button>
        <button type="button" onClick={annuler} disabled={envoi}>
          Annuler
        </button>
      </div>
    </form>
  );
}

export function Comptes() {
  const { utilisateur: moi } = useAuth();
  const [comptes, setComptes] = useState<CompteUtilisateur[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [filtreRole, setFiltreRole] = useState<'' | Role>('');
  const [filtreActif, setFiltreActif] = useState<'' | 'true' | 'false'>('');
  const [formulaire, setFormulaire] = useState<'nouveau' | CompteUtilisateur | null>(null);
  const [motDePasse, setMotDePasse] = useState<MotDePasseAffiche | null>(null);

  // Compteur qui relance le chargement après une création, une modification ou un changement de filtre.
  const [rechargement, setRechargement] = useState(0);
  const charger = useCallback(() => setRechargement((n) => n + 1), []);

  useEffect(() => {
    let actif = true;
    const q = new URLSearchParams();
    if (filtreRole) q.set('role', filtreRole);
    if (filtreActif) q.set('actif', filtreActif);
    const requete = q.toString();
    appelApi<CompteUtilisateur[]>(`/users${requete ? `?${requete}` : ''}`)
      .then((liste) => {
        if (!actif) return;
        setComptes(liste);
        setErreur(null);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [filtreRole, filtreActif, rechargement]);

  async function modifier(compte: CompteUtilisateur, corps: CorpsModificationCompte, motDePasseTemporaire?: string) {
    setErreur(null);
    try {
      await appelApi(`/users/${compte.id}`, { methode: 'PATCH', corps });
      if (motDePasseTemporaire) setMotDePasse({ nom: compte.nom, email: compte.email, motDePasse: motDePasseTemporaire });
      charger();
    } catch (e) {
      setErreur(messageErreur(e));
    }
  }

  function basculerActif(c: CompteUtilisateur) {
    if (c.actif && !window.confirm(`Désactiver le compte de ${c.nom} ? Sa session s'arrête tout de suite.`)) return;
    void modifier(c, { actif: !c.actif });
  }

  function reinitialiser(c: CompteUtilisateur) {
    if (!window.confirm(`Réinitialiser le mot de passe de ${c.nom} ? Ses sessions s'arrêtent et un mot de passe temporaire sera créé.`)) return;
    const temporaire = genererMotDePasse();
    void modifier(c, { motDePasseTemporaire: temporaire }, temporaire);
  }

  return (
    <section>
      <h1>Comptes</h1>

      <div className="filtres">
        <label>
          Rôle{' '}
          <select value={filtreRole} onChange={(e) => setFiltreRole(e.target.value as '' | Role)}>
            <option value="">Tous</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {LIBELLE_ROLE[r]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Statut{' '}
          <select value={filtreActif} onChange={(e) => setFiltreActif(e.target.value as '' | 'true' | 'false')}>
            <option value="">Tous</option>
            <option value="true">Actifs</option>
            <option value="false">Désactivés</option>
          </select>
        </label>
        <button type="button" className="principal" onClick={() => setFormulaire('nouveau')}>
          Nouveau compte
        </button>
      </div>

      {motDePasse && <EncartMotDePasse info={motDePasse} fermer={() => setMotDePasse(null)} />}

      {formulaire && (
        <FormulaireCompte
          key={formulaire === 'nouveau' ? 'nouveau' : formulaire.id}
          compte={formulaire === 'nouveau' ? undefined : formulaire}
          annuler={() => setFormulaire(null)}
          termine={({ compte, motDePasse: mdp }) => {
            setFormulaire(null);
            if (mdp) setMotDePasse({ nom: compte.nom, email: compte.email, motDePasse: mdp });
            charger();
          }}
        />
      )}

      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!erreur && comptes === null && <p className="discret">Chargement…</p>}
      {comptes?.length === 0 && <p className="discret">Aucun compte ne correspond à ces filtres.</p>}
      {comptes && comptes.length > 0 && (
        <div className="defile">
          <table className="comptes">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Email</th>
                <th>Rôles</th>
                <th>Statut</th>
                <th>Dernière connexion</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {comptes.map((c) => (
                <tr key={c.id} className={c.actif ? undefined : 'inactif'}>
                  <td>{c.nom}</td>
                  <td>{c.email}</td>
                  <td>{c.roles.map((r) => LIBELLE_ROLE[r]).join(', ')}</td>
                  <td>
                    {c.actif ? 'Actif' : 'Désactivé'}
                    {c.doitChangerMotDePasse && <span className="discret"> · mot de passe temporaire</span>}
                  </td>
                  <td>{dateFr(c.derniereConnexion)}</td>
                  <td className="actions">
                    <button type="button" onClick={() => setFormulaire(c)}>
                      Modifier
                    </button>
                    <button type="button" onClick={() => basculerActif(c)} disabled={c.id === moi?.id && c.actif}>
                      {c.actif ? 'Désactiver' : 'Activer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => reinitialiser(c)}
                      disabled={c.id === moi?.id}
                      title={c.id === moi?.id ? 'Pour votre propre compte, utilisez « Mot de passe » dans l’en-tête' : undefined}
                    >
                      Réinitialiser le mot de passe
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
