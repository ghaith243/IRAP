/** Cocher des segments sans attribut « à contrôler », puis les valider d'un coup après confirmation (US-213). */
import type { ResultatGroupe, SegmentValidable } from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { pk } from '../format';
import { urlPhoto } from '../photos/fichier';
import type { Choix } from './controle';

interface Props {
  campagne: string;
  /** Change après chaque décision : la liste est alors relue. */
  etat: string;
  /** Un segment avec une correction non enregistrée ne doit pas être validé avec les valeurs de l'IA. */
  brouillons: Map<string, Choix>;
  surValidation: () => void;
}

export function ValidationGroupee({ campagne, etat, brouillons, surValidation }: Props) {
  const [liste, setListe] = useState<SegmentValidable[]>([]);
  const [coches, setCoches] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<SegmentValidable[]>(`/campaigns/${campagne}/segments/validables`)
      .then((l) => actif && setListe(l))
      .catch((e: unknown) => actif && setMessage(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [campagne, etat]);

  const choisis = liste.filter((s) => coches.includes(s.id) && !brouillons.has(s.id));
  const changer = (ids: string[]) => {
    setCoches(ids);
    setConfirmation(false);
  };

  async function valider() {
    setEnvoi(true);
    try {
      const r = await appelApi<ResultatGroupe>(`/campaigns/${campagne}/segments/validate`, {
        methode: 'POST',
        corps: { segments: choisis.map(({ id, version }) => ({ id, version })) },
      });
      setMessage(`${r.valides} segment(s) validé(s)${r.ignores > 0 ? `, ${r.ignores} ignoré(s) car modifié(s) entre-temps` : ''}.`);
      changer([]);
      surValidation();
    } catch (e) {
      setMessage(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  }

  if (liste.length === 0 && !message) return null;
  return (
    <details data-testid="validation-groupee">
      <summary>Valider plusieurs segments ({liste.length} possible(s))</summary>
      {message && <p role="status">{message}</p>}
      {liste.length > 0 && (
        <>
          <p>
            <label>
              <input type="checkbox" checked={choisis.length === liste.length} onChange={(e) => changer(e.target.checked ? liste.map((s) => s.id) : [])} /> tout cocher
            </label>
          </p>
          {liste.map((s) => (
            <label key={s.id} style={{ display: 'inline-block', margin: '0 1rem 1rem 0' }}>
              <img src={urlPhoto(s.photo, 'thumb')} alt="" width={160} height={90} />
              <br />
              <input
                type="checkbox"
                checked={coches.includes(s.id) && !brouillons.has(s.id)}
                disabled={brouillons.has(s.id) || envoi}
                onChange={() => changer(coches.includes(s.id) ? coches.filter((x) => x !== s.id) : [...coches, s.id])}
              />{' '}
              PK {pk(s.pkDebut)} à {pk(s.pkFin)}
              {brouillons.has(s.id) && ' (correction non enregistrée)'}
            </label>
          ))}
          {confirmation ? (
            <div className="boutons-ligne" role="alert">
              <span>Valider {choisis.length} segment(s) avec les valeurs proposées par l’IA ?</span>
              <button type="button" className="principal" onClick={() => void valider()} disabled={envoi || choisis.length === 0}>
                Confirmer
              </button>
              <button type="button" onClick={() => setConfirmation(false)} disabled={envoi}>
                Annuler
              </button>
            </div>
          ) : (
            <div className="boutons-ligne">
              <button type="button" onClick={() => setConfirmation(true)} disabled={choisis.length === 0}>
                Valider la sélection ({choisis.length})
              </button>
            </div>
          )}
        </>
      )}
    </details>
  );
}
