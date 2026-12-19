/** « Mes photos » d'une campagne (US-108, US-109) : miniatures lues dans IndexedDB, état de l'envoi et fiche de chaque photo. */
import type { CampagneDetail } from '@irap/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErreurApi, appelApi } from '../api';
import { nombre, taille } from '../collecte/format';
import { AlerteSession, BoutonReessayer, TexteEnvoi } from '../collecte/EtatEnvoi';
import { useCompteurs, useEnvoi, useEspace } from '../collecte/hooks';
import { resumeEspace, stockagePhotos, type PhotoStockee } from '../collecte/stockage';

const LIBELLE_STATUT_PHOTO: Record<PhotoStockee['statut'], string> = {
  a_envoyer: 'À envoyer',
  echec: 'En échec, nouvel essai automatique',
  refusee: 'Refusée par le serveur',
  envoyee: 'Envoyée',
};

/** Image lue dans un Blob : son adresse locale est créée à l'affichage et libérée au retrait (sûr en StrictMode). */
function ImageBlob({ blob, alt, loading }: { blob: Blob; alt: string; loading?: 'lazy' }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={ref} alt={alt} loading={loading} />;
}

export function MesPhotos() {
  const { id } = useParams();
  const [photos, setPhotos] = useState<PhotoStockee[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nomRoute, setNomRoute] = useState<string | null>(null);
  /** Téléphone partagé : on ne montre pas les photos d'un autre collecteur (l'API répond 404). Hors connexion, on les montre. */
  const [acces, setAcces] = useState<'attente' | 'permis' | 'refuse'>('attente');
  const [choisie, setChoisie] = useState<string | null>(null);
  const { version, sessionExpiree } = useEnvoi();
  const compteurs = useCompteurs(id, version);
  const espace = useEspace(compteurs?.envoyees);

  useEffect(() => {
    if (!id) return;
    let actif = true;
    stockagePhotos
      .lister(id)
      .then((liste) => actif && setPhotos(liste))
      .catch(() => actif && setErreur("Impossible de lire les photos enregistrées sur ce téléphone."));
    return () => {
      actif = false;
    };
  }, [id, version]);

  useEffect(() => {
    if (!id) return;
    let actif = true;
    // Le nom de la route est un confort : hors connexion, les photos s'affichent quand même.
    appelApi<CampagneDetail>(`/campaigns/${id}`)
      .then((d) => {
        if (!actif) return;
        setNomRoute(d.route.nom);
        setAcces('permis');
      })
      .catch((e: unknown) => actif && setAcces(e instanceof ErreurApi && e.statut === 404 ? 'refuse' : 'permis'));
    return () => {
      actif = false;
    };
  }, [id]);

  const fiche = photos?.find((p) => p.clientId === choisie) ?? null;

  if (acces !== 'permis') {
    return (
      <section>
        <p>
          <Link to="/collecte">← Mes campagnes</Link>
        </p>
        {acces === 'attente' ? (
          <p className="discret">Chargement…</p>
        ) : (
          <p className="alerte" role="alert">
            Cette campagne n'est pas à vous : ses photos ne sont visibles que par son collecteur.
          </p>
        )}
      </section>
    );
  }

  return (
    <section>
      <p>
        <Link to="/collecte">← Mes campagnes</Link>
      </p>
      <h1>Mes photos{nomRoute && ` · ${nomRoute}`}</h1>
      <p className="discret">
        Une photo reste sur ce téléphone jusqu'à ce que le serveur l'ait reçue ; ensuite, seule sa miniature est gardée.
        {espace && resumeEspace(espace, taille) && ` Stockage : ${resumeEspace(espace, taille)}.`}
      </p>
      <AlerteSession expiree={sessionExpiree} />
      {id && compteurs && photos && photos.length > 0 && (
        <p>
          <TexteEnvoi compteurs={compteurs} /> <BoutonReessayer campagne={id} compteurs={compteurs} />
        </p>
      )}
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!erreur && photos === null && <p className="discret">Chargement…</p>}
      {photos?.length === 0 && <p className="discret">Aucune photo pour cette campagne.</p>}
      {photos && photos.length > 0 && (
        <>
          <p>
            <strong>{photos.length}</strong> photo{photos.length > 1 ? 's' : ''}
          </p>
          <ul className="vignettes">
            {photos.map((p, i) => (
              <li key={p.clientId}>
                <button
                  type="button"
                  className={`envoi-${p.statut}`}
                  onClick={() => setChoisie(p.clientId)}
                  aria-label={`Photo ${i + 1} : ${LIBELLE_STATUT_PHOTO[p.statut]}`}
                >
                  <ImageBlob blob={p.miniature} alt={`Photo ${i + 1}`} loading="lazy" />
                  <span>{i + 1}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {fiche && (
        <div className="fiche-voile" role="dialog" aria-label="Fiche de la photo">
          <div className="fiche">
            <ImageBlob blob={fiche.image ?? fiche.miniature} alt="Photo en grand" />
            <dl>
              <dt>Statut</dt>
              <dd>
                {LIBELLE_STATUT_PHOTO[fiche.statut]}
                {fiche.erreur && ` (${fiche.erreur})`}
              </dd>
              <dt>clientId</dt>
              <dd>{fiche.metadonnees.clientId}</dd>
              <dt>campagne</dt>
              <dd>{fiche.metadonnees.campagne}</dd>
              <dt>route</dt>
              <dd>{fiche.metadonnees.route}</dd>
              <dt>lat</dt>
              <dd>{fiche.metadonnees.lat.toFixed(6)}</dd>
              <dt>lon</dt>
              <dd>{fiche.metadonnees.lon.toFixed(6)}</dd>
              <dt>precisionM</dt>
              <dd>{nombre(fiche.metadonnees.precisionM, 1)} m</dd>
              <dt>capDeg</dt>
              <dd>{fiche.metadonnees.capDeg === null ? 'absent' : `${nombre(fiche.metadonnees.capDeg)} °`}</dd>
              <dt>vitesseKmh</dt>
              <dd>{fiche.metadonnees.vitesseKmh === null ? 'absente' : `${nombre(fiche.metadonnees.vitesseKmh, 1)} km/h`}</dd>
              <dt>prisLe</dt>
              <dd>{fiche.metadonnees.prisLe}</dd>
              <dt>Image</dt>
              <dd>
                {fiche.largeur} × {fiche.hauteur} px · {fiche.image ? taille(fiche.image.size) : 'sur le serveur'}
              </dd>
            </dl>
            <button type="button" className="principal grand" onClick={() => setChoisie(null)}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
