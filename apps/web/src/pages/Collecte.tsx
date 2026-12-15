/** Liste des campagnes du collecteur (US-106). */
import type { CampagneResume } from '@irap/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../api';
import { nombre } from '../collecte/format';

export const LIBELLE_STATUT: Record<string, string> = {
  preparee: 'Préparée',
  en_cours: 'En cours',
  terminee: 'Terminée',
  validee: 'Validée',
};

export function Collecte() {
  const [campagnes, setCampagnes] = useState<CampagneResume[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<CampagneResume[]>('/campaigns')
      .then((liste) => actif && setCampagnes(liste))
      .catch((e: Error) => actif && setErreur(e.message));
    return () => {
      actif = false;
    };
  }, []);

  return (
    <section>
      <h1>Mes campagnes</h1>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!erreur && campagnes === null && <p className="discret">Chargement…</p>}
      {campagnes?.length === 0 && <p className="discret">Aucune campagne à collecter pour le moment.</p>}
      {campagnes && campagnes.length > 0 && (
        <ul className="campagnes">
          {campagnes.map((c) => (
            <li key={c.id}>
              <div>
                <strong>{c.routeNom}</strong> · {c.sens}
                <div className="discret">
                  {new Date(c.date).toLocaleDateString('fr-FR')} · une photo tous les {nombre(c.pasPhotoKm * 1000)} m
                  {c.vehicule && ` · ${c.vehicule}`}
                </div>
              </div>
              <span className={`statut statut-${c.statut}`}>{LIBELLE_STATUT[c.statut] ?? c.statut}</span>
              <Link to={`/collecte/${c.id}/photos`}>Mes photos</Link>
              <Link className="bouton principal" to={`/collecte/${c.id}`}>
                {c.statut === 'en_cours' ? 'Continuer' : 'Ouvrir'}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
