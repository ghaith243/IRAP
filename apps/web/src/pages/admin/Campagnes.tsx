/** Liste des campagnes pour l'administrateur : filtres, statut, avancement (US-105). */
import { STATUTS_CAMPAGNE, type CampagneGestion } from '@irap/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../../api';
import { Avancement } from '../../campagnes/Avancement';
import { LIBELLE_SENS, LIBELLE_STATUT, dateFr } from '../../campagnes/libelles';
import { useReferences } from '../../campagnes/references';
import { messageErreur } from '../../erreurs';
import { nombre, pk } from '../../format';

export function Campagnes() {
  const { references, erreur: erreurReferences } = useReferences();
  const [filtreStatut, setFiltreStatut] = useState('');
  const [filtreRoute, setFiltreRoute] = useState('');
  const [filtreCollecteur, setFiltreCollecteur] = useState('');
  const [campagnes, setCampagnes] = useState<CampagneGestion[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    // « vue=gestion » : la liste de l'administrateur, même s'il a aussi le rôle collecteur.
    const q = new URLSearchParams({ vue: 'gestion' });
    if (filtreStatut) q.set('statut', filtreStatut);
    if (filtreRoute) q.set('route', filtreRoute);
    if (filtreCollecteur) q.set('collecteur', filtreCollecteur);
    appelApi<CampagneGestion[]>(`/campaigns?${q.toString()}`)
      .then((liste) => {
        if (!actif) return;
        setCampagnes(liste);
        setErreur(null);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [filtreStatut, filtreRoute, filtreCollecteur]);

  const filtree = filtreStatut !== '' || filtreRoute !== '' || filtreCollecteur !== '';

  return (
    <section>
      <h1>Campagnes</h1>

      <div className="filtres">
        <label>
          Statut{' '}
          <select value={filtreStatut} onChange={(e) => setFiltreStatut(e.target.value)}>
            <option value="">Tous</option>
            {STATUTS_CAMPAGNE.map((s) => (
              <option key={s} value={s}>
                {LIBELLE_STATUT[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Route{' '}
          <select value={filtreRoute} onChange={(e) => setFiltreRoute(e.target.value)}>
            <option value="">Toutes</option>
            {references?.routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nom}
              </option>
            ))}
          </select>
        </label>
        <label>
          Collecteur{' '}
          <select value={filtreCollecteur} onChange={(e) => setFiltreCollecteur(e.target.value)}>
            <option value="">Tous</option>
            {references?.collecteurs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </label>
        <Link className="bouton principal" to="/admin/campagnes/nouvelle">
          Nouvelle campagne
        </Link>
      </div>

      {(erreur ?? erreurReferences) && (
        <p className="alerte" role="alert">
          {erreur ?? erreurReferences}
        </p>
      )}
      {!erreur && campagnes === null && <p className="discret">Chargement…</p>}
      {campagnes?.length === 0 && (
        <p className="discret">{filtree ? 'Aucune campagne ne correspond à ces filtres.' : 'Aucune campagne. Créez-en une avec « Nouvelle campagne ».'}</p>
      )}

      {campagnes && campagnes.length > 0 && (
        <div className="defile">
          <table className="comptes tableau-cartes">
            <thead>
              <tr>
                <th>Route</th>
                <th>Sens</th>
                <th>Date</th>
                <th>Collecteur</th>
                <th>Pas</th>
                <th>Statut</th>
                <th>Avancement</th>
              </tr>
            </thead>
            <tbody>
              {campagnes.map((c) => (
                <tr key={c.id}>
                  <td data-libelle="Route">
                    <Link to={`/admin/campagnes/${c.id}`}>{c.routeNom}</Link>
                    <span className="discret">
                      {' '}
                      · PK {pk(c.pkDebut)} à {pk(c.pkFin)}
                    </span>
                    {c.vehicule && <span className="discret"> · {c.vehicule}</span>}
                  </td>
                  <td data-libelle="Sens">{LIBELLE_SENS[c.sens]}</td>
                  <td data-libelle="Date">{dateFr(c.date)}</td>
                  <td data-libelle="Collecteur">{c.collecteur.nom}</td>
                  <td data-libelle="Pas">{nombre(c.pasPhotoKm * 1000)} m</td>
                  <td data-libelle="Statut">
                    <span className={`statut statut-${c.statut}`}>{LIBELLE_STATUT[c.statut]}</span>
                  </td>
                  <td data-libelle="Avancement">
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
