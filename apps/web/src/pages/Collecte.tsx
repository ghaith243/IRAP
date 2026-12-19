/** Liste des campagnes du collecteur (US-106), et photos des campagnes terminées encore sur le téléphone (US-109). */
import type { CampagneDetail, CampagneResume } from '@irap/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErreurApi, appelApi } from '../api';
import { LIBELLE_STATUT } from '../campagnes/libelles';
import { AlerteSession, BoutonReessayer, TexteEnvoi } from '../collecte/EtatEnvoi';
import { nombre } from '../collecte/format';
import { useCompteurs, useEnvoi } from '../collecte/hooks';
import { stockagePhotos } from '../collecte/stockage';

/** Une campagne qui n'est plus à collecter, mais dont les photos sont sur ce téléphone. */
function CampagneTerminee({ id, version }: { id: string; version: number }) {
  const compteurs = useCompteurs(id, version);
  const [detail, setDetail] = useState<CampagneDetail | null>(null);
  /** Téléphone partagé : ces photos sont celles d'un autre collecteur (l'API répond 404). */
  const [autreCompte, setAutreCompte] = useState(false);
  useEffect(() => {
    let actif = true;
    appelApi<CampagneDetail>(`/campaigns/${id}`)
      .then((d) => actif && setDetail(d))
      .catch((e: unknown) => actif && setAutreCompte(e instanceof ErreurApi && e.statut === 404));
    return () => {
      actif = false;
    };
  }, [id]);

  if (autreCompte) {
    const aEnvoyer = compteurs ? compteurs.aEnvoyer + compteurs.echec : 0;
    // Rien à montrer, sauf s'il reste des photos à envoyer : son collecteur doit se reconnecter ici.
    if (aEnvoyer === 0) return null;
    return (
      <li>
        <div>
          <strong>Campagne d'un autre collecteur</strong>
          <div className="discret">
            {aEnvoyer} photo{aEnvoyer > 1 ? 's' : ''} pas encore envoyée{aEnvoyer > 1 ? 's' : ''} : son collecteur doit se connecter sur ce téléphone, puis appuyer sur « Réessayer ».
          </div>
        </div>
      </li>
    );
  }

  return (
    <li>
      <div>
        <strong>{detail ? detail.route.nom : 'Campagne'}</strong>
        {detail && ` · ${detail.campagne.sens} · ${new Date(detail.campagne.date).toLocaleDateString('fr-FR')}`}
        <div className="discret">{compteurs && <TexteEnvoi compteurs={compteurs} />}</div>
      </div>
      <BoutonReessayer campagne={id} compteurs={compteurs} />
      <Link to={`/collecte/${id}/photos`}>Mes photos</Link>
    </li>
  );
}

export function Collecte() {
  const [campagnes, setCampagnes] = useState<CampagneResume[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [surTelephone, setSurTelephone] = useState<string[]>([]);
  const { version, sessionExpiree } = useEnvoi();

  useEffect(() => {
    let actif = true;
    appelApi<CampagneResume[]>('/campaigns')
      .then((liste) => actif && setCampagnes(liste))
      .catch((e: Error) => actif && setErreur(e.message));
    return () => {
      actif = false;
    };
  }, []);

  useEffect(() => {
    let actif = true;
    stockagePhotos
      .campagnes()
      .then((ids) => actif && setSurTelephone(ids))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, []);

  // Sans la liste de l'API (chargement ou panne), on ne sait pas encore lesquelles sont terminées.
  const terminees = campagnes || erreur ? surTelephone.filter((id) => !campagnes?.some((c) => c.id === id)) : [];

  return (
    <section>
      <h1>Mes campagnes</h1>
      <AlerteSession expiree={sessionExpiree} />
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
      {terminees.length > 0 && (
        <>
          <h2>{campagnes ? 'Campagnes terminées' : 'Photos sur ce téléphone'}</h2>
          <ul className="campagnes">
            {terminees.map((id) => (
              <CampagneTerminee key={id} id={id} version={version} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
