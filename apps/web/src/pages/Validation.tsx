/**
 * Écran de validation (F2.3, US-206) : on passe de segment en segment, dans l'ordre de la route.
 * Après chaque décision, l'écran va seul au prochain segment à contrôler. Les segments sans photo viendront avec US-209.
 * « À contrôler d'abord » (US-208) : le même parcours, mais les segments où l'IA hésite le plus en premier.
 */
import { ordreIncertitude, type CampagneDetail, type ResumeSegment, type SegmentDetail, type SegmentsCampagne, type StatutSegment } from '@irap/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { appelApi } from '../api';
import { dateFr } from '../campagnes/libelles';
import { messageErreur } from '../erreurs';
import { pk } from '../format';
import { urlPhoto } from '../photos/fichier';
import { ControleSegment } from '../validation/ControleSegment';
import { actionClavier, prochainAControler, type Choix } from '../validation/controle';
import { ValidationGroupee } from '../validation/ValidationGroupee';

const LIBELLE_STATUT_SEGMENT: Record<StatutSegment, string> = { a_valider: 'À valider', valide: 'Validé', rejete: 'Rejeté' };
const AFFICHES_D_ABORD = 8;

type Ordre = 'parcours' | 'incertitude';
const ordonner = (segments: readonly ResumeSegment[], ordre: Ordre) => (ordre === 'parcours' ? [...segments] : ordreIncertitude(segments));
const pourcent = (c: number) => `${Math.round(c * 100)} %`;

export function Validation() {
  const { id } = useParams();
  const [detail, setDetail] = useState<CampagneDetail | null>(null);
  const [liste, setListe] = useState<SegmentsCampagne | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [brouillons] = useState(() => new Map<string, Choix>());
  const [ordre, setOrdre] = useState<Ordre>('parcours');
  /** Aussi les segments sans photo, à saisir à la main (US-209). */
  const [tous, setTous] = useState(false);
  /** Augmente après une validation groupée, pour relire la campagne (US-213). */
  const [recharge, setRecharge] = useState(0);

  useEffect(() => {
    let actif = true;
    Promise.all([appelApi<CampagneDetail>(`/campaigns/${id}`), appelApi<SegmentsCampagne>(`/campaigns/${id}/segments${tous ? '?tous=1' : ''}`)])
      .then(([d, l]) => {
        if (!actif) return;
        setDetail(d);
        setListe(l);
        setIndex(prochainAControler(ordonner(l.segments, 'parcours'), -1) ?? 0);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id, tous, recharge]);

  // Les segments dans l'ordre choisi : l'index et la navigation se lisent dans cette liste.
  const segments = useMemo(() => (liste ? ordonner(liste.segments, ordre) : []), [liste, ordre]);
  const total = segments.length;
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
      const tous = liste.segments.map((x) => (x.id === s.id ? { ...x, statut: s.statut } : x));
      setListe({ ...liste, segments: tous });
      // Si l'on a déjà changé de segment pendant l'envoi, on y reste. L'ordre ne dépend pas du statut : les index restent justes.
      const ordonnes = ordonner(tous, ordre);
      setIndex((i) => (ordonnes[i]?.id === s.id ? (prochainAControler(ordonnes, i) ?? i) : i));
    },
    [liste, ordre],
  );

  function changerOrdre(nouvel: Ordre) {
    if (!liste || nouvel === ordre) return;
    setOrdre(nouvel);
    setIndex(prochainAControler(ordonner(liste.segments, nouvel), -1) ?? 0);
  }
  const allerA = (id: string) => setIndex(Math.max(0, segments.findIndex((x) => x.id === id)));

  // La photo du prochain segment est chargée d'avance.
  const prochain = liste ? prochainAControler(segments, index) : null;
  const photoSuivante = prochain === null ? undefined : segments[prochain]?.photos[0];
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
  const sansPhoto = detail.couverture.segments - liste.segments.filter((s) => s.photos.length > 0).length;
  const segment = segments[index];
  // « À contrôler d'abord » : les segments à valider sous le seuil, ou sans proposition, du plus incertain au moins incertain.
  const incertains = ordreIncertitude(liste.segments).filter((s) => s.statut === 'a_valider' && (s.confianceMin === null || s.confianceMin < liste.seuilConfiance));
  return (
    <section>
      {retour}
      <h1>
        {detail.route.nom} · {detail.campagne.sens}
      </h1>
      <p className="discret">
        {dateFr(detail.campagne.date)} · <strong data-testid="compteur">{valides} / {total} segments{tous ? '' : ' avec photo'} validés</strong>
        {rejetes > 0 && ` · ${rejetes} rejeté${rejetes > 1 ? 's' : ''}`}
        {sansPhoto > 0 && ` · ${sansPhoto} sans photo`}
      </p>
      {(sansPhoto > 0 || tous) && (
        <p>
          <label>
            <input type="checkbox" checked={tous} onChange={(e) => setTous(e.target.checked)} /> inclure les segments sans photo (saisie à la main)
          </label>
        </p>
      )}
      {total > 0 && (
        <div className="filtres" role="group" aria-label="Ordre des segments">
          <span>Ordre :</span>
          <label>
            <input type="radio" name="ordre" checked={ordre === 'parcours'} onChange={() => changerOrdre('parcours')} /> celui du parcours
          </label>
          <label>
            <input type="radio" name="ordre" checked={ordre === 'incertitude'} onChange={() => changerOrdre('incertitude')} /> à contrôler d'abord (l'IA hésite)
          </label>
        </div>
      )}
      {ordre === 'incertitude' && (
        <div className="a-controler" data-testid="a-controler">
          <h2>À contrôler d'abord</h2>
          <p className="discret">
            {incertains.length === 0
              ? 'Plus aucun segment à valider sous le seuil : l’IA est sûre d’elle partout ailleurs.'
              : `${incertains.length} segment${incertains.length > 1 ? 's' : ''} à valider où l’IA est sous ${pourcent(liste.seuilConfiance)} de confiance (seuil modifiable dans Paramètres), le plus incertain d’abord.`}
          </p>
          {incertains.length > 0 && (
            <ol className="liste-incertains">
              {incertains.slice(0, AFFICHES_D_ABORD).map((s) => (
                <li key={s.id} className={s.id === segment?.id ? 'ligne-choisie' : undefined}>
                  <button type="button" className="lien" onClick={() => allerA(s.id)}>
                    PK {pk(s.pkDebut)} à {pk(s.pkFin)}
                  </button>{' '}
                  <span className="discret">· {s.confianceMin === null ? 'aucune proposition de l’IA' : `confiance ${pourcent(s.confianceMin)}`}</span>
                </li>
              ))}
            </ol>
          )}
          {incertains.length > AFFICHES_D_ABORD && <p className="discret">… et {incertains.length - AFFICHES_D_ABORD} autres, dans l’ordre de « Suivant ».</p>}
        </div>
      )}
      <ValidationGroupee
        campagne={detail.campagne.id}
        etat={`${valides}-${rejetes}-${recharge}`}
        brouillons={brouillons}
        surValidation={() => setRecharge((r) => r + 1)}
      />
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
          <ControleSegment key={`${segment.id}-${recharge}`} id={segment.id} seuil={liste.seuilConfiance} brouillons={brouillons} surDecision={surDecision} />
          <p className="discret">
            Clavier : <kbd>V</kbd> valider et passer au suivant · <kbd>1</kbd> à <kbd>8</kbd> aller à un attribut · <kbd>←</kbd> <kbd>→</kbd> changer de
            segment
          </p>
        </>
      )}
    </section>
  );
}