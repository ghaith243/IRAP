/** Fiche d'une campagne : détails, avancement, modifier, rouvrir, supprimer (US-105). */
import type { BilanCalcul, CampagneDetail } from '@irap/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErreurApi, appelApi } from '../../api';
import { Avancement } from '../../campagnes/Avancement';
import { FormulaireCampagne } from '../../campagnes/FormulaireCampagne';
import { LIBELLE_SENS_LONG, LIBELLE_STATUT, dateChamp, dateFr } from '../../campagnes/libelles';
import { useReferences } from '../../campagnes/references';
import { messageErreur } from '../../erreurs';
import { nombre, pk } from '../../format';

export function FicheCampagne() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { references, erreur: erreurReferences } = useReferences();
  const [detail, setDetail] = useState<CampagneDetail | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [modification, setModification] = useState(false);

  // Compteur qui relance le chargement après une modification ou un changement de statut.
  const [rechargement, setRechargement] = useState(0);
  const recharger = useCallback(() => setRechargement((n) => n + 1), []);

  useEffect(() => {
    let actif = true;
    appelApi<CampagneDetail>(`/campaigns/${id}`)
      .then((d) => {
        if (!actif) return;
        setDetail(d);
        setErreur(null);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id, rechargement]);

  if (erreur && !detail) {
    return (
      <section>
        <p className="alerte" role="alert">
          {erreur}
        </p>
        <p>
          <Link to="/admin/campagnes">Retour aux campagnes</Link>
        </p>
      </section>
    );
  }
  if (!detail) return <p className="discret">Chargement…</p>;

  const { campagne, route, avancement, couverture, analyse, etoiles, transitionsPossibles } = detail;
  const preparee = campagne.statut === 'preparee';
  const rouvrable = campagne.statut === 'terminee' && transitionsPossibles.includes('en_cours');

  async function rouvrir() {
    if (!window.confirm('Rouvrir cette collecte ? Elle repasse « en cours » et le collecteur la retrouve dans son application.')) return;
    setErreur(null);
    setAction('rouvrir');
    try {
      await appelApi(`/campaigns/${campagne.id}/statut`, { methode: 'PATCH', corps: { statut: 'en_cours' } });
      recharger();
    } catch (e) {
      setErreur(e instanceof ErreurApi ? e.message : messageErreur(e));
    } finally {
      setAction(null);
    }
  }

  async function recalculer() {
    setErreur(null);
    setAction('recalculer');
    try {
      await appelApi<BilanCalcul>(`/campaigns/${campagne.id}/compute`, { methode: 'POST' });
      recharger();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setAction(null);
    }
  }

  async function supprimer() {
    if (!window.confirm(`Supprimer la campagne « ${route.nom} » du ${dateFr(campagne.date)} ? Cette action est définitive.`)) return;
    setErreur(null);
    setAction('supprimer');
    try {
      await appelApi(`/campaigns/${campagne.id}`, { methode: 'DELETE' });
      navigate('/admin/campagnes', { replace: true });
    } catch (e) {
      setErreur(e instanceof ErreurApi ? e.message : messageErreur(e));
      setAction(null);
    }
  }

  return (
    <section>
      <p>
        <Link to="/admin/campagnes">← Campagnes</Link>
      </p>
      <h1>
        {route.nom} · {campagne.sens}
        <span className={`statut statut-${campagne.statut}`} style={{ marginLeft: '0.75rem' }}>
          {LIBELLE_STATUT[campagne.statut]}
        </span>
      </h1>

      {!route.tronconsComplets && (
        <p className="alerte" role="status" data-testid="alerte-troncons">
          Les tronçons de cette route sont incomplets : le calcul des étoiles aura besoin qu’ils couvrent toute la route.{' '}
          <Link to={`/admin/routes/${route.id}`}>Compléter les tronçons</Link>
        </p>
      )}

      <dl className="fiche-infos">
        <dt>Route</dt>
        <dd>
          <Link to={`/admin/routes/${route.id}`}>{route.nom}</Link> ({route.classe}, PK {nombre(route.pkDebut, 1)} à {nombre(route.pkFin, 1)})
        </dd>
        <dt>Partie à photographier</dt>
        <dd>
          PK {pk(campagne.pkDebut)} à {pk(campagne.pkFin)}
        </dd>
        <dt>Sens</dt>
        <dd>{LIBELLE_SENS_LONG[campagne.sens]}</dd>
        <dt>Date</dt>
        <dd>{dateFr(campagne.date)}</dd>
        <dt>Véhicule</dt>
        <dd>{campagne.vehicule || '—'}</dd>
        <dt>Pas entre deux photos</dt>
        <dd>{nombre(campagne.pasPhotoKm * 1000)} m</dd>
        <dt>Collecteur</dt>
        <dd>{campagne.collecteur.nom}</dd>
        <dt>Avancement</dt>
        <dd>
          <Avancement photosRecues={avancement.photosRecues} photosAttendues={avancement.photosAttendues} />
        </dd>
        <dt>Segments de 100 m</dt>
        <dd data-testid="couverture">
          {couverture.avecPhoto} avec photo sur {couverture.segments}
          {couverture.horsItineraire > 0 && ` · ${couverture.horsItineraire} photo${couverture.horsItineraire > 1 ? 's' : ''} hors itinéraire`}
        </dd>
        <dt>Analyse par l’IA</dt>
        <dd data-testid="analyse">
          {analyse.analysees} photo{analyse.analysees > 1 ? 's' : ''} analysée{analyse.analysees > 1 ? 's' : ''}
          {analyse.enAttente > 0 && ` · ${analyse.enAttente} en attente`}
          {analyse.erreurs > 0 && <span className="envoi-echec"> · {analyse.erreurs} en erreur</span>}
        </dd>
        <dt>Étoiles</dt>
        <dd data-testid="etoiles">
          {etoiles.calcules} segment{etoiles.calcules > 1 ? 's' : ''} noté{etoiles.calcules > 1 ? 's' : ''} · {etoiles.incomplets} incomplet
          {etoiles.incomplets > 1 ? 's' : ''}
          {etoiles.aRecalculer && <span className="envoi-echec"> · à recalculer</span>}
        </dd>
      </dl>

      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {erreurReferences && (
        <p className="alerte" role="alert">
          {erreurReferences}
        </p>
      )}

      <div className="boutons-ligne">
        <button type="button" onClick={() => setModification(true)} disabled={!preparee || modification || !references} title={preparee ? undefined : 'Une campagne démarrée ne peut plus être modifiée'}>
          Modifier
        </button>
        {campagne.statut === 'terminee' && (
          <button type="button" onClick={rouvrir} disabled={!rouvrable || action !== null} title={rouvrable ? undefined : 'Vous ne pouvez pas rouvrir cette campagne'}>
            Rouvrir la collecte
          </button>
        )}
        <button type="button" className={etoiles.aRecalculer ? 'principal' : undefined} onClick={recalculer} disabled={preparee || action !== null}>
          {action === 'recalculer' ? 'Calcul…' : 'Recalculer les étoiles'}
        </button>
        <button
          type="button"
          onClick={supprimer}
          disabled={!preparee || avancement.photosRecues > 0 || action !== null}
          title={!preparee ? 'Seule une campagne préparée peut être supprimée' : avancement.photosRecues > 0 ? 'Cette campagne a déjà des photos' : undefined}
        >
          Supprimer
        </button>
      </div>

      {modification && references && (
        <FormulaireCampagne
          key={rechargement}
          references={references}
          campagne={{
            id: campagne.id,
            routeId: route.id,
            sens: campagne.sens,
            pkDebut: campagne.pkDebut,
            pkFin: campagne.pkFin,
            date: dateChamp(campagne.date),
            vehicule: campagne.vehicule,
            pasPhotoKm: campagne.pasPhotoKm,
            collecteur: campagne.collecteur,
          }}
          termine={() => {
            setModification(false);
            recharger();
          }}
          annuler={() => setModification(false)}
        />
      )}
    </section>
  );
}
