/** Un paramètre : ses champs, ses boutons et son historique (US-306). */
import { verifierParametre, type ParametreLu } from '@irap/shared';
import { useState, type FormEvent } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { depuisTextes, enTextes, lignesDe, resumer } from './champs';

const memes = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function CarteParametre({ parametre, libelle, surChange }: { parametre: ParametreLu; libelle: string; surChange: (p: ParametreLu) => void }) {
  const [textes, setTextes] = useState(() => enTextes(parametre.valeur));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const { cle, valeur, defaut, historique } = parametre;
  const change = !memes(textes, enTextes(valeur));

  const modifier = (t: typeof textes) => {
    setTextes(t);
    setErreur(null);
    setEnregistre(false);
  };

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    const lue = depuisTextes(defaut, textes);
    const verdict = lue === null ? { erreur: 'Chaque champ doit contenir un nombre' } : verifierParametre(cle, lue);
    if ('erreur' in verdict) return setErreur(verdict.erreur);
    setEnvoi(true);
    setErreur(null);
    try {
      const recu = await appelApi<ParametreLu>(`/parameters/${cle}`, { methode: 'PATCH', corps: { valeur: verdict.valeur } });
      setTextes(enTextes(recu.valeur));
      setEnregistre(true);
      surChange(recu);
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form className="parametre" onSubmit={soumettre} noValidate aria-label={libelle}>
      <h3>
        {libelle} {!memes(valeur, defaut) && <span className="badge badge-demo">Modifié</span>}
      </h3>
      {lignesDe(defaut, cle).map((ligne) => (
        <p key={ligne[0]!.id}>
          {ligne.map((c) => (
            <label key={c.id}>
              {c.avant}{' '}
              <input
                inputMode="decimal"
                aria-label={c.avant.length > 1 ? undefined : c.avant === ':' ? 'Facteur' : libelle}
                value={textes[c.id] ?? ''}
                onChange={(e) => modifier({ ...textes, [c.id]: e.target.value })}
              />{' '}
              {c.apres}{' '}
            </label>
          ))}
        </p>
      ))}
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {enregistre && (
        <p className="ecart-ok" role="status">
          Enregistré.
        </p>
      )}
      <div className="boutons-ligne">
        <button type="submit" className="principal" disabled={!change || envoi}>
          Enregistrer
        </button>
        {change && (
          <button type="button" onClick={() => modifier(enTextes(valeur))} disabled={envoi}>
            Annuler
          </button>
        )}
        {!memes(textes, enTextes(defaut)) && (
          <button type="button" onClick={() => modifier(enTextes(defaut))} disabled={envoi}>
            Valeur d'origine
          </button>
        )}
      </div>
      {historique.length > 0 && (
        <details>
          <summary>
            Historique ({historique.length} modification{historique.length > 1 ? 's' : ''})
          </summary>
          <ul>
            {historique.map((h) => (
              <li key={h.le}>
                {new Date(h.le).toLocaleString('fr-FR')}, {h.auteur ?? 'compte supprimé'} : <s>{resumer(h.ancienneValeur)}</s> → <strong>{resumer(h.nouvelleValeur)}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </form>
  );
}
