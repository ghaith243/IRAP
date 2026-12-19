/**
 * Photos d'une campagne sur la carte, et visionneuse le long de la route (US-111).
 * Les photos arrivent de l'API dans l'ordre du parcours. Au clavier : flèches gauche et droite.
 */
import type { CampagneDetail, PhotoCampagne } from '@irap/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { appelApi } from '../api';
import { dateFr } from '../campagnes/libelles';
import { messageErreur } from '../erreurs';
import { nombre, pk } from '../format';
import { PointCourant, PointsPhotos } from '../photos/PointsPhotos';
import { urlPhoto } from '../photos/fichier';
import { Carte } from '../routes/Carte';

/** En lecture, temps d'affichage de chaque photo une fois chargée. */
const PAUSE_LECTURE_MS = 700;

export function Visionneuse() {
  const { id } = useParams();
  const [detail, setDetail] = useState<CampagneDetail | null>(null);
  const [photos, setPhotos] = useState<PhotoCampagne[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [lecture, setLecture] = useState(false);
  /** Dernière photo dont l'image est affichée, ou en erreur : la lecture attend avant de passer à la suivante. */
  const [chargee, setChargee] = useState<string | null>(null);
  const [enErreur, setEnErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    Promise.all([appelApi<CampagneDetail>(`/campaigns/${id}`), appelApi<PhotoCampagne[]>(`/campaigns/${id}/photos`)])
      .then(([d, liste]) => {
        if (!actif) return;
        setDetail(d);
        setPhotos(liste);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id]);

  const total = photos?.length ?? 0;
  const aller = useCallback((i: number) => setIndex(Math.min(Math.max(i, 0), Math.max(total - 1, 0))), [total]);
  /** Un choix à la main arrête la lecture. */
  const choisir = useCallback(
    (i: number) => {
      setLecture(false);
      aller(i);
    },
    [aller],
  );

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      // Dans la barre de défilement, les flèches font déjà avancer ; sur la carte, elles la déplacent.
      if (e.target instanceof HTMLElement && e.target.closest('input, .leaflet-container')) return;
      if (e.key === 'ArrowRight') choisir(index + 1);
      else if (e.key === 'ArrowLeft') choisir(index - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [choisir, index]);

  const photo = photos?.[index];
  const suivante = photos?.[index + 1];

  // L'image suivante est chargée d'avance : le défilement reste fluide.
  useEffect(() => {
    if (suivante) new Image().src = urlPhoto(suivante.id);
  }, [suivante]);

  const derniere = index >= total - 1;
  useEffect(() => {
    if (!lecture || !photo || chargee !== photo.id) return;
    const minuteur = setTimeout(() => (derniere ? setLecture(false) : aller(index + 1)), PAUSE_LECTURE_MS);
    return () => clearTimeout(minuteur);
  }, [lecture, photo, chargee, derniere, aller, index]);

  const lignes = useMemo(
    () => (detail ? [{ cle: 'trace', coordinates: detail.campagne.trace.coordinates, couleur: '#5b6573', epaisseur: 3 }] : []),
    [detail],
  );

  const retour = (
    <p>
      <Link to="/photos">← Photos des campagnes</Link>
    </p>
  );
  if (erreur) {
    return (
      <section>
        {retour}
        <p className="alerte" role="alert">
          {erreur}
        </p>
      </section>
    );
  }
  if (!detail || !photos) return <p className="discret">Chargement…</p>;

  const hors = photos.filter((p) => p.horsItineraire).length;
  return (
    <section>
      {retour}
      <h1>
        {detail.route.nom} · {detail.campagne.sens}
      </h1>
      <p className="discret">
        {dateFr(detail.campagne.date)} · PK {pk(detail.campagne.pkDebut)} à {pk(detail.campagne.pkFin)} · {total} photo{total > 1 ? 's' : ''}
        {hors > 0 && (
          <>
            {' '}
            · <span className="envoi-echec">{hors} hors itinéraire</span>
          </>
        )}
      </p>

      <div className="visionneuse">
        <Carte lignes={lignes} hauteur={460}>
          <PointsPhotos photos={photos} choisir={choisir} />
          {photo && <PointCourant photo={photo} />}
        </Carte>

        {!photo ? (
          <p className="discret">Aucune photo reçue pour cette campagne.</p>
        ) : (
          <div>
            <div className="visionneuse-image">
              {enErreur === photo.id ? (
                <p>Image introuvable sur le serveur.</p>
              ) : (
                <img
                  src={urlPhoto(photo.id)}
                  alt={photo.pk === null ? 'Photo hors itinéraire' : `Photo au PK ${pk(photo.pk)}`}
                  data-testid="photo"
                  onLoad={() => setChargee(photo.id)}
                  onError={() => {
                    setEnErreur(photo.id);
                    setChargee(photo.id);
                  }}
                />
              )}
            </div>
            <input
              type="range"
              min={0}
              max={total - 1}
              value={index}
              onChange={(e) => choisir(Number(e.target.value))}
              aria-label="Position le long de la route"
              aria-valuetext={`Photo ${index + 1} sur ${total}`}
            />
            <div className="boutons-ligne">
              <button type="button" onClick={() => choisir(index - 1)} disabled={index === 0}>
                ← Précédente
              </button>
              <button type="button" onClick={() => choisir(index + 1)} disabled={derniere}>
                Suivante →
              </button>
              <button
                type="button"
                onClick={() => {
                  // Relancer à la fin reprend au début.
                  if (!lecture && derniere) aller(0);
                  setLecture(!lecture);
                }}
                disabled={total < 2}
              >
                {lecture ? 'Pause' : 'Lecture'}
              </button>
            </div>
            <dl className="fiche-infos" data-testid="infos-photo">
              <dt>Photo</dt>
              <dd>
                {index + 1} sur {total}
              </dd>
              <dt>PK</dt>
              <dd>{photo.pk === null ? <span className="envoi-echec">hors itinéraire</span> : pk(photo.pk)}</dd>
              <dt>Segment</dt>
              <dd>{photo.segment ? `PK ${pk(photo.segment.pkDebut)} à ${pk(photo.segment.pkFin)}` : '—'}</dd>
              <dt>Prise le</dt>
              <dd>{new Date(photo.prisLe).toLocaleString('fr-FR')}</dd>
              <dt>Vitesse</dt>
              <dd>{photo.vitesseKmh === null ? '—' : `${nombre(photo.vitesseKmh)} km/h`}</dd>
              <dt>Cap</dt>
              <dd>{photo.capDeg === null ? '—' : `${nombre(photo.capDeg)}°`}</dd>
              <dt>Position</dt>
              <dd>
                {photo.lat.toFixed(6)}, {photo.lon.toFixed(6)}
                {photo.precisionM !== null && ` (± ${nombre(photo.precisionM)} m)`}
              </dd>
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}
