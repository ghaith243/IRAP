/** Interrupteurs de contre-mesures et étoiles avant / après, sans rien enregistrer (US-308). */
import {
  CATEGORIES_USAGERS,
  CONTRE_MESURES,
  LIBELLES_CATEGORIE,
  contreMesuresUtiles,
  type CodeAttribut,
  type CodeContreMesure,
  type ResultatCategorie,
  type Simulation,
} from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { nombre } from '../format';
import { Etoiles } from './TableauEtoiles';

function Cellule({ r }: { r: ResultatCategorie }) {
  if (r.statut !== 'calcule') return <span className="etoiles etoiles-na">Non applicable</span>;
  return (
    <>
      <Etoiles nombre={r.etoiles} /> <span className="discret">SRS {nombre(r.srs, 2)}</span>
    </>
  );
}

export function SimulationSegment({ id, attributs }: { id: string; attributs: Record<CodeAttribut, string> }) {
  const [mesures, setMesures] = useState<CodeContreMesure[]>([]);
  // La réponse est gardée avec la demande à laquelle elle répond : une ancienne réponse n'est jamais affichée.
  const [reponse, setReponse] = useState<{ demande: CodeContreMesure[]; simulation?: Simulation; erreur?: string } | null>(null);
  const simulation = reponse?.demande === mesures ? reponse.simulation : undefined;
  const erreur = reponse?.demande === mesures ? reponse.erreur : undefined;
  const utiles = contreMesuresUtiles(attributs);

  useEffect(() => {
    if (mesures.length === 0) return;
    let actif = true;
    appelApi<Simulation>(`/segments/${id}/simulate`, { methode: 'POST', corps: { mesures } })
      .then((s) => actif && setReponse({ demande: mesures, simulation: s }))
      .catch((e: unknown) => actif && setReponse({ demande: mesures, erreur: messageErreur(e) }));
    return () => {
      actif = false;
    };
  }, [id, mesures]);

  const basculer = (code: CodeContreMesure) => setMesures((m) => (m.includes(code) ? m.filter((x) => x !== code) : [...m, code]));

  if (utiles.length === 0) return null;
  return (
    <>
      <h3>Simuler une contre-mesure</h3>
      <p className="discret">Les données du segment ne sont pas modifiées.</p>
      {utiles.map((code) => (
        <label key={code} style={{ display: 'block' }}>
          <input type="checkbox" checked={mesures.includes(code)} onChange={() => basculer(code)} /> {CONTRE_MESURES[code].libelle}
        </label>
      ))}
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {simulation && (
        <table className="tableau-etoiles">
          <thead>
            <tr>
              <th>Usagers</th>
              <th>Actuel</th>
              <th>Simulé</th>
            </tr>
          </thead>
          <tbody>
            {CATEGORIES_USAGERS.map((c) => (
              <tr key={c}>
                <th scope="row">{LIBELLES_CATEGORIE[c]}</th>
                <td>
                  <Cellule r={simulation.avant[c]} />
                </td>
                <td>
                  <Cellule r={simulation.apres[c]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
