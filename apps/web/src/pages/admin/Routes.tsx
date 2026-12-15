/** Liste des routes et carte de toutes les routes (US-103). */
import type { RouteResume } from '@irap/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../../api';
import { nombre } from '../../format';
import { messageErreur } from '../../erreurs';
import { Carte, type LigneCarte } from '../../routes/Carte';

const COULEURS = ['#12406b', '#c2410c', '#15803d', '#7e22ce', '#be123c', '#0e7490'];

export function Routes() {
  const [routes, setRoutes] = useState<RouteResume[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<RouteResume[]>('/routes?trace=1')
      .then((liste) => actif && setRoutes(liste))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, []);

  const lignes: LigneCarte[] = (routes ?? []).flatMap((r, i) =>
    r.trace
      ? [
          {
            cle: r.id,
            coordinates: r.trace.coordinates,
            couleur: COULEURS[i % COULEURS.length]!,
            infobulle: `${r.nom} · PK ${nombre(r.pkDebut, 1)} à ${nombre(r.pkFin, 1)}`,
          },
        ]
      : [],
  );

  return (
    <section>
      <h1>Routes</h1>
      <p>
        <Link className="bouton principal" to="/admin/routes/nouvelle">
          Nouvelle route
        </Link>
      </p>

      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!erreur && routes === null && <p className="discret">Chargement…</p>}
      {routes?.length === 0 && <p className="discret">Aucune route. Ajoutez-en une avec « Nouvelle route ».</p>}

      {routes && routes.length > 0 && (
        <>
          <Carte lignes={lignes} />
          <div className="defile">
            <table className="comptes tableau-cartes">
              <thead>
                <tr>
                  <th>Nom</th>
                  <th>Classe</th>
                  <th>PK</th>
                  <th>Longueur du tracé</th>
                  <th>Tronçons</th>
                  <th>Campagnes</th>
                </tr>
              </thead>
              <tbody>
                {routes.map((r) => (
                  <tr key={r.id}>
                    <td data-libelle="Nom">
                      <Link to={`/admin/routes/${r.id}`}>{r.nom}</Link>
                      {r.demo && <span className="badge badge-demo">démo</span>}
                    </td>
                    <td data-libelle="Classe">{r.classe}</td>
                    <td data-libelle="PK">
                      {nombre(r.pkDebut, 1)} à {nombre(r.pkFin, 1)}
                    </td>
                    <td data-libelle="Longueur du tracé">{nombre(r.longueurTraceKm, 1)} km</td>
                    <td data-libelle="Tronçons">
                      {r.nbTroncons}
                      {!r.tronconsComplets && <span className="badge badge-alerte">tronçons incomplets</span>}
                    </td>
                    <td data-libelle="Campagnes">{r.nbCampagnes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
