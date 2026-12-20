/** Campagnes commencées : on en choisit une pour parcourir ses photos (US-111), valider ses segments (US-206) ou voir ses étoiles (US-303). */
import type { CampagneGestion } from '@irap/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../api';
import { Avancement } from '../campagnes/Avancement';
import { LIBELLE_SENS, LIBELLE_STATUT, dateFr } from '../campagnes/libelles';
import { messageErreur } from '../erreurs';
import { pk } from '../format';

export function CampagnesPhotos({ titre = 'Photos des campagnes', chemin = '/photos' }: { titre?: string; chemin?: string }) {
  const [campagnes, setCampagnes] = useState<CampagneGestion[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<CampagneGestion[]>('/campaigns?vue=consultation')
      .then((liste) => actif && setCampagnes(liste))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, []);

  return (
    <section>
      <h1>{titre}</h1>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!erreur && campagnes === null && <p className="discret">Chargement…</p>}
      {campagnes?.length === 0 && <p className="discret">Aucune campagne commencée pour le moment.</p>}
      {campagnes && campagnes.length > 0 && (
        <div className="defile">
          <table className="comptes tableau-cartes">
            <thead>
              <tr>
                <th>Route</th>
                <th>Sens</th>
                <th>Date</th>
                <th>Statut</th>
                <th>Photos</th>
              </tr>
            </thead>
            <tbody>
              {campagnes.map((c) => (
                <tr key={c.id}>
                  <td data-libelle="Route">
                    <Link to={`${chemin}/${c.id}`}>{c.routeNom}</Link>
                    <span className="discret">
                      {' '}
                      · PK {pk(c.pkDebut)} à {pk(c.pkFin)}
                    </span>
                  </td>
                  <td data-libelle="Sens">{LIBELLE_SENS[c.sens]}</td>
                  <td data-libelle="Date">{dateFr(c.date)}</td>
                  <td data-libelle="Statut">
                    <span className={`statut statut-${c.statut}`}>{LIBELLE_STATUT[c.statut]}</span>
                  </td>
                  <td data-libelle="Photos">
                    <Avancement photosRecues={c.photosRecues} photosAttendues={c.photosAttendues} />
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
