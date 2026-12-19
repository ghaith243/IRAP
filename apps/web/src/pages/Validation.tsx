/**
 * Écran de validation (F2.3, US-206) : on passe de segment en segment, dans l'ordre de la route.
 * Après chaque décision, l'écran va seul au prochain segment à contrôler. Les segments sans photo viendront avec US-209.
 */
import type { CampagneDetail, SegmentDetail, SegmentsCampagne, StatutSegment } from '@irap/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { appelApi } from '../api';
import { dateFr } from '../campagnes/libelles';
import { messageErreur } from '../erreurs';
import { pk } from '../format';
import { urlPhoto } from '../photos/fichier';
import { ControleSegment } from '../validation/ControleSegment';
import { actionClavier, prochainAControler, type Choix } from '../validation/controle';

const LIBELLE_STATUT_SEGMENT: Record<StatutSegment, string> = { a_valider: 'À valider', valide: 'Validé', rejete: 'Rejeté' };

export function Validation() {
  const { id } = useParams();
  const [detail, setDetail] = useState<CampagneDetail | null>(null);
  const [liste, setListe] = useState<SegmentsCampagne | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [brouillons] = useState(() => new Map<string, Choix>());

  useEffect(() => {
    let actif = true;
    Promise.all([appelApi<CampagneDetail>(`/campaigns/${id}`), appelApi<SegmentsCampagne>(`/campaigns/${id}/segments`)])
      .then(([d, l]) => {
        if (!actif) return;
        setDetail(d);
        setListe(l);
        setIndex(prochainAControler(l.segments, -1) ?? 0);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id]);

  const total = liste?.segments.length ?? 0;
  const aller = useCallback((pas: number) => setIndex((i) => Math.min(Math.max(i + pas, 0), Math.max(total - 1, 0))), [total]);

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const action = actionClavier(e, e.target instanceof HTMLSelectElement);
      if (action?.type !== 'aller') return;
      e.preventDefault();
      aller(action.pas);
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [aller]);

  const surDecision = useCallback(
    (s: SegmentDetail) => {
      if (!liste) return;
      const segments = liste.segments.map((x) => (x.id === s.id ? { ...x, statut: s.statut } : x));
      setListe({ ...liste, segments });
      // Si l'on a déjà changé de segment pendant l'envoi, on y reste.
      setIndex((i) => (segments[i]?.id === s.id ? (prochainAControler(segments, i) ?? i) : i));
    },
    [liste],
  );

  // La photo du prochain segment est chargée d'avance.
  const prochain = liste ? prochainAControler(liste.segments, index) : null;
  const photoSuivante = prochain === null ? undefined : liste?.segments[prochain]?.photos[0];
  useEffect(() => {
    if (photoSuivante) new Image().src = urlPhoto(photoSuivante);
  }, [photoSuivante]);

  const retour = (
    <p>
      <Link to="/validation">← Campagnes à valider</Link>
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
  if (!detail || !liste) return <p className="discret">Chargement…</p>;

  const compter = (statut: StatutSegment) => liste.segments.filter((s) => s.statut === statut).length;
  const [valides, rejetes, restants] = [compter('valide'), compter('rejete'), compter('a_valider')];
  const sansPhoto = detail.couverture.segments - total;
  const segment = liste.segments[index];
  return (
    <section>
      {retour}
      <h1>
        {detail.route.nom} · {detail.campagne.sens}
      </h1>
      <p className="discret">
        {dateFr(detail.campagne.date)} · <strong data-testid="compteur">{valides} / {total} segments avec photo validés</strong>
        {rejetes > 0 && ` · ${rejetes} rejeté${rejetes > 1 ? 's' : ''}`}
        {sansPhoto > 0 && ` · ${sansPhoto} sans photo`}
      </p>
      {!segment ? (
        <p className="discret">Aucun segment avec photo dans cette campagne.</p>
      ) : (
        <>
          {restants === 0 && (
            <p className="ecart-ok" role="status">
              Tous les segments avec photo sont contrôlés. Vous pouvez encore revenir sur une décision.
            </p>
          )}
          <div className="validation-barre">
            <button type="button" onClick={() => aller(-1)} disabled={index === 0}>
              ← Précédent
            </button>
            <h2>
              Segment PK {pk(segment.pkDebut)} à {pk(segment.pkFin)}{' '}
              <span className={`statut statut-segment-${segment.statut}`}>{LIBELLE_STATUT_SEGMENT[segment.statut]}</span>
            </h2>
            <button type="button" onClick={() => aller(1)} disabled={index >= total - 1}>
              Suivant →
            </button>
          </div>
          <ControleSegment key={segment.id} id={segment.id} seuil={liste.seuilConfiance} brouillons={brouillons} surDecision={surDecision} />
          <p className="discret">
            Clavier : <kbd>V</kbd> valider et passer au suivant · <kbd>1</kbd> à <kbd>8</kbd> aller à un attribut · <kbd>←</kbd> <kbd>→</kbd> changer de
            segment
          </p>
        </>
      )}
    </section>
  );
}
