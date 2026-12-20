/** Paramètres du calcul des étoiles, de l'IA et de la collecte (F3.6, US-306). */
import { GROUPES_PARAMETRES, type CleParametre, type ParametreLu } from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../../api';
import { messageErreur } from '../../erreurs';
import { CarteParametre } from '../../parametres/CarteParametre';
import { RecalculerTout } from '../../parametres/RecalculerTout';

export function Parametres() {
  const [parametres, setParametres] = useState<ParametreLu[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<ParametreLu[]>('/parameters')
      .then((p) => actif && setParametres(p))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, []);

  const remplacer = (p: ParametreLu) => setParametres((liste) => liste?.map((x) => (x.cle === p.cle ? p : x)) ?? null);

  return (
    <section>
      <h1>Paramètres</h1>
      <p className="discret">
        SRS = somme des (probabilité × gravité × facteur de vitesse). Ces valeurs s'inspirent des fiches iRAP : ce ne sont pas les facteurs officiels.
        Chaque modification est gardée dans l'historique.
      </p>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      <RecalculerTout />
      {!parametres && !erreur && <p className="discret">Chargement…</p>}
      {parametres &&
        GROUPES_PARAMETRES.map((g) => (
          <section key={g.titre}>
            <h2>{g.titre}</h2>
            <div className="parametres">
              {Object.entries(g.parametres).map(([cle, libelle]) => {
                const p = parametres.find((x) => x.cle === (cle as CleParametre));
                return p && <CarteParametre key={cle} parametre={p} libelle={libelle} surChange={remplacer} />;
              })}
            </div>
          </section>
        ))}
    </section>
  );
}
