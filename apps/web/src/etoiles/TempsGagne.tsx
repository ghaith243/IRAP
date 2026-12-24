/** Temps moyen par segment avec l'IA et à la main, et heures gagnées sur la campagne (F2.8, US-212). */
import type { ResumeDurees, TempsCampagne } from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { nombre } from '../format';

const secondes = (s: number | null) => (s === null ? '—' : `${nombre(s, 1)} s`);

function Ligne({ titre, resume }: { titre: string; resume: ResumeDurees }) {
  return (
    <tr>
      <th scope="row">{titre}</th>
      <td>{secondes(resume.moyenneS)}</td>
      <td>{secondes(resume.medianeS)}</td>
      <td>{resume.nombre}</td>
    </tr>
  );
}

export function TempsGagne({ campagne }: { campagne: string }) {
  const [reponse, setReponse] = useState<{ campagne: string; temps?: TempsCampagne; erreur?: string } | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<TempsCampagne>(`/campaigns/${campagne}/temps`)
      .then((temps) => actif && setReponse({ campagne, temps }))
      .catch((e: unknown) => actif && setReponse({ campagne, erreur: messageErreur(e) }));
    return () => {
      actif = false;
    };
  }, [campagne]);

  if (reponse?.campagne !== campagne) return null;
  const { temps, erreur } = reponse;
  if (!temps) {
    return (
      <p className="alerte" role="alert">
        {erreur}
      </p>
    );
  }
  return (
    <section data-testid="temps-gagne">
      <h2>Temps gagné avec l’IA</h2>
      <table className="tableau-etoiles">
        <thead>
          <tr>
            <th>Par segment</th>
            <th>Moyenne</th>
            <th>Médiane</th>
            <th>Mesures</th>
          </tr>
        </thead>
        <tbody>
          <Ligne titre="Avec l’IA et validation" resume={temps.avecIa} />
          <Ligne titre="Codage à la main" resume={temps.aLaMain} />
        </tbody>
      </table>
      <p>
        {temps.heuresGagnees === null ? (
          'Pas encore assez de mesures pour comparer.'
        ) : (
          <>
            {temps.heuresGagnees >= 0 ? 'Temps gagné' : 'Temps perdu'} sur la campagne : <strong>{nombre(Math.abs(temps.heuresGagnees), 2)} h</strong>
          </>
        )}
      </p>
      <p className="discret">Les mesures de plus de 5 minutes (pauses) sont écartées.</p>
    </section>
  );
}
