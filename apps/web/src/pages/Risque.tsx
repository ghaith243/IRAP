/** Risque observé (F4) pour le consultant : une route, sa période d'analyse et ses sections (US-405). */
import type { RouteResume } from '@irap/shared';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { SectionsRoute } from '../risque/SectionsRoute';

export function Risque() {
  const [routes, setRoutes] = useState<RouteResume[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    let actif = true;
    appelApi<RouteResume[]>('/routes')
      .then((liste) => actif && setRoutes(liste))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, []);

  // La route choisie reste dans l'adresse : on peut revenir ou partager le lien.
  const choisie = routes?.find((r) => r.id === params.get('route')) ?? routes?.[0];

  return (
    <section>
      <h1>Risque observé</h1>
      <p className="discret">
        Le risque observé part des accidents passés, alors que les étoiles mesurent la route elle-même. Choisissez une route et la période d'analyse.
      </p>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {routes?.length === 0 && <p>Aucune route.</p>}
      {routes && choisie && (
        <>
          <div className="filtres">
            <label>
              Route{' '}
              <select value={choisie.id} onChange={(e) => setParams({ route: e.target.value })}>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nom}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <SectionsRoute key={choisie.id} route={choisie} />
        </>
      )}
    </section>
  );
}
