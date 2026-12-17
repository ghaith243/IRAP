/**
 * Préparation et collecte d'une campagne (US-106) : liste de contrôle, puis écran de collecte en paysage
 * avec caméra, GPS, écran allumé, pause automatique en arrière-plan et confirmation de fin.
 */
import type { CampagneDetail } from '@irap/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErreurApi, appelApi } from '../api';
import { gpsPrecis, toutEstPret } from '../collecte/controle';
import { Declencheur, type PositionGps } from '../collecte/declencheur';
import { VerrouEcran } from '../collecte/ecran';
import { AlerteSession, BoutonReessayer, TexteEnvoi } from '../collecte/EtatEnvoi';
import { fileEnvoi } from '../collecte/envoi';
import { useBatterie, useCompteurs, useEnvoi, useEspace, usePortrait } from '../collecte/hooks';
import { creerCamera, creerGps, modeSimulation } from '../collecte/fabrique';
import { vitesseSimulee } from '../collecte/simulation';
import type { SourceCamera, SourceGps } from '../collecte/sources';
import { construireMetadonnees, demanderPersistance, resumeEspace, stockagePhotos } from '../collecte/stockage';
import { msVersKmh, nombre, taille } from '../collecte/format';
import { pk } from '../format';

type Etat = 'preparation' | 'en_cours' | 'pause';
type CausePause = 'manuelle' | 'arriere_plan';

const messageErreur = (e: unknown) => (e instanceof ErreurApi || e instanceof Error ? e.message : 'Erreur inattendue.');

export function CollecteCampagne() {
  const { id } = useParams();
  const navigate = useNavigate();
  const portrait = usePortrait();
  const batterie = useBatterie();

  const [detail, setDetail] = useState<CampagneDetail | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);
  const [etat, setEtat] = useState<Etat>('preparation');
  const [cause, setCause] = useState<CausePause | null>(null);
  const [fixe, setFixe] = useState(false);
  const [brancheCochee, setBrancheCochee] = useState(false);
  const [position, setPosition] = useState<PositionGps | null>(null);
  const [erreurGps, setErreurGps] = useState<string | null>(null);
  const [mesure, setMesure] = useState<{ photos: number; manquees: number; prochaineM: number | null }>({
    photos: 0,
    manquees: 0,
    prochaineM: null,
  });
  const [simulation] = useState(modeSimulation);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [confirmerArret, setConfirmerArret] = useState(false);
  const [etaitEnCours, setEtaitEnCours] = useState(false);
  const [persistant, setPersistant] = useState<boolean | null>(null);
  const espace = useEspace(mesure.photos);
  const { version, sessionExpiree } = useEnvoi();
  const compteurs = useCompteurs(id, version);

  const videoRef = useRef<HTMLVideoElement>(null);
  const etatRef = useRef<Etat>('preparation');
  const declencheur = useRef<Declencheur | null>(null);
  const camera = useRef<SourceCamera | null>(null);
  const gps = useRef<SourceGps | null>(null);
  const verrou = useRef(new VerrouEcran());

  const changerEtat = useCallback((e: Etat) => {
    etatRef.current = e;
    setEtat(e);
  }, []);

  // Chargement de la campagne, de sa route et du réglage de précision.
  useEffect(() => {
    let actif = true;
    appelApi<CampagneDetail>(`/campaigns/${id}`)
      .then((d) => actif && setDetail(d))
      .catch((e: unknown) => actif && setErreurChargement(e instanceof ErreurApi && e.statut === 404 ? 'Campagne introuvable.' : messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id]);

  // Valeurs stables : un changement de statut de la campagne ne doit pas relancer le GPS (ni le faux GPS de la simulation).
  const routeId = detail?.route.id;
  // La partie de la route à photographier : c'est elle que suit le faux GPS de la simulation.
  const trace = detail?.campagne.trace;
  const sens = detail?.campagne.sens;

  // Le compteur de photos reprend ce qui est déjà stocké sur le téléphone pour cette campagne.
  useEffect(() => {
    if (!id) return;
    let actif = true;
    stockagePhotos
      .compter(id)
      .then((n) => actif && setMesure((m) => ({ ...m, photos: n })))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [id]);

  /** Prend la photo depuis le flux de la caméra, sans appui, et la range dans IndexedDB avec sa position. */
  const photographier = useCallback(
    async (pos: PositionGps) => {
      try {
        const source = camera.current;
        if (!source || !id || !routeId) throw new Error('Caméra fermée');
        const images = await source.capturer();
        const metadonnees = construireMetadonnees({ campagne: id, route: routeId }, pos);
        await stockagePhotos.ajouter(metadonnees, images);
        fileEnvoi.nouvellePhoto();
        setMesure((m) => ({ ...m, photos: m.photos + 1 }));
      } catch {
        setMesure((m) => ({ ...m, manquees: m.manquees + 1 }));
      }
    },
    [id, routeId],
  );

  const surPosition = useCallback(
    (pos: PositionGps) => {
      setPosition(pos);
      setErreurGps(null);
      const d = declencheur.current;
      if (!d || etatRef.current !== 'en_cours') return;
      const r = d.ajouter(pos);
      setMesure((m) => ({ ...m, prochaineM: r.prochaineDansM }));
      if (r.declenche) void photographier(pos);
    },
    [photographier],
  );

  // Le GPS tourne dès l'ouverture de la campagne : la liste de contrôle affiche sa précision en direct.
  useEffect(() => {
    if (!trace || !sens) return;
    const source = creerGps(trace, sens);
    gps.current = source;
    source.demarrer(surPosition, setErreurGps);
    return () => {
      source.arreter();
      gps.current = null;
    };
  }, [trace, sens, surPosition]);

  // Pas de photo en portrait ni en pause : le déclencheur ne compte alors aucune distance.
  useEffect(() => {
    const d = declencheur.current;
    if (!d) return;
    if (etat === 'en_cours' && !portrait) d.reprendre();
    else d.pause();
  }, [etat, portrait]);

  // Application en arrière-plan : pause automatique ; au retour, on reprend l'écran allumé.
  useEffect(() => {
    function surVisibilite() {
      if (document.visibilityState === 'hidden') {
        if (etatRef.current === 'en_cours') {
          setCause('arriere_plan');
          changerEtat('pause');
        }
      } else if (etatRef.current !== 'preparation') {
        void verrou.current.redemander();
      }
    }
    document.addEventListener('visibilitychange', surVisibilite);
    return () => document.removeEventListener('visibilitychange', surVisibilite);
  }, [changerEtat]);

  // Tout couper si l'on quitte la page.
  useEffect(() => {
    const v = verrou.current;
    return () => {
      camera.current?.arreter();
      void v.liberer();
    };
  }, []);

  const precisionMaxM = detail?.precisionMaxM ?? 20;
  // Détecté en charge : coché d'office. Sinon (non branché, ou détection impossible) : case à cocher à la main.
  const brancheDetectee = simulation || (batterie.disponible && batterie.branche === true);
  const branche = brancheDetectee || brancheCochee;
  const precisionOk = gpsPrecis(position?.precisionM ?? null, precisionMaxM);
  const pret = toutEstPret({ fixe, precisionM: position?.precisionM ?? null, precisionMaxM, branche });

  async function demarrer() {
    if (!detail || !videoRef.current) return;
    setErreur(null);
    setOccupe(true);
    const source = creerCamera();
    try {
      await source.demarrer(videoRef.current);
      camera.current = source;
      await verrou.current.demander();
      if (detail.campagne.statut === 'preparee') {
        await appelApi(`/campaigns/${id}/statut`, { methode: 'PATCH', corps: { statut: 'en_cours' } });
        setDetail({ ...detail, campagne: { ...detail.campagne, statut: 'en_cours' } });
      }
      declencheur.current = new Declencheur(detail.campagne.pasPhotoKm * 1000, detail.precisionMaxM);
      setMesure((m) => ({ ...m, manquees: 0, prochaineM: null }));
      void demanderPersistance().then(setPersistant);
      setCause(null);
      gps.current?.collecteDemarree?.();
      changerEtat('en_cours');
    } catch (e) {
      source.arreter();
      camera.current = null;
      await verrou.current.liberer();
      setErreur(messageErreur(e));
    } finally {
      setOccupe(false);
    }
  }

  function mettreEnPause() {
    setCause('manuelle');
    changerEtat('pause');
  }

  async function reprendre() {
    setErreur(null);
    const source = camera.current;
    if (source && !source.actif() && videoRef.current) {
      try {
        await source.demarrer(videoRef.current);
      } catch (e) {
        setErreur(messageErreur(e));
        return;
      }
    }
    await verrou.current.redemander();
    setCause(null);
    changerEtat('en_cours');
  }

  function demanderArret() {
    setEtaitEnCours(etatRef.current === 'en_cours');
    if (etatRef.current === 'en_cours') {
      setCause('manuelle');
      changerEtat('pause');
    }
    setConfirmerArret(true);
  }

  function annulerArret() {
    setConfirmerArret(false);
    if (etaitEnCours) void reprendre();
  }

  async function terminer(campagneTerminee: boolean) {
    setErreur(null);
    setOccupe(true);
    try {
      if (campagneTerminee) await appelApi(`/campaigns/${id}/statut`, { methode: 'PATCH', corps: { statut: 'terminee' } });
      camera.current?.arreter();
      camera.current = null;
      await verrou.current.liberer();
      declencheur.current = null;
      navigate('/collecte', { replace: true });
    } catch (e) {
      setErreur(messageErreur(e));
      setOccupe(false);
    }
  }

  if (erreurChargement) {
    return (
      <section>
        <h1>Collecte</h1>
        <p className="alerte" role="alert">
          {erreurChargement}
        </p>
        <Link to="/collecte">Retour à mes campagnes</Link>
      </section>
    );
  }
  if (!detail) return <p className="discret">Chargement…</p>;

  const { campagne, route } = detail;
  const enCollecte = etat !== 'preparation';
  const vitesse = msVersKmh(position?.vitesseMs ?? null);

  return (
    <div className={enCollecte ? 'collecte-plein' : 'collecte-prep'}>
      <video ref={videoRef} className={enCollecte ? 'collecte-video' : 'cache'} playsInline muted autoPlay />

      {!enCollecte && (
        <section>
          <p>
            <Link to="/collecte">← Mes campagnes</Link>
          </p>
          {simulation && (
            <p className="alerte">
              Mode simulation : fausse caméra et faux GPS qui suit la route à {nombre(vitesseSimulee())} km/h.
            </p>
          )}
          <h1>{route.nom}</h1>
          <p className="discret">
            Du PK {pk(campagne.sens === 'aller' ? campagne.pkDebut : campagne.pkFin)} au PK{' '}
            {pk(campagne.sens === 'aller' ? campagne.pkFin : campagne.pkDebut)} · {campagne.sens} · {new Date(campagne.date).toLocaleDateString('fr-FR')} · une photo tous les{' '}
            {nombre(campagne.pasPhotoKm * 1000)} m
            {campagne.vehicule && ` · ${campagne.vehicule}`}
          </p>

          <h2>Avant de démarrer</h2>
          <ul className="controle">
            <li>
              <label>
                <input type="checkbox" checked={fixe} onChange={(e) => setFixe(e.target.checked)} />
                Téléphone fixé au pare-brise
              </label>
            </li>
            <li>
              <label>
                <input type="checkbox" checked={precisionOk} readOnly disabled />
                GPS précis{' '}
                <span className="discret">
                  (précision actuelle : {position ? `${nombre(position.precisionM)} m` : 'en attente de position'}, maximum{' '}
                  {nombre(precisionMaxM)} m)
                </span>
              </label>
              {erreurGps && (
                <p className="alerte" role="alert">
                  {erreurGps}
                </p>
              )}
            </li>
            <li>
              <label>
                <input
                  type="checkbox"
                  checked={branche}
                  disabled={brancheDetectee}
                  onChange={(e) => setBrancheCochee(e.target.checked)}
                />
                Téléphone branché{' '}
                <span className="discret">
                  {brancheDetectee ? '(détecté automatiquement)' : '(non détecté : cochez si le téléphone est branché)'}
                </span>
              </label>
            </li>
          </ul>

          <p className="discret" data-testid="espace">
            Stockage du téléphone : {(espace && resumeEspace(espace, taille)) ?? 'place disponible inconnue'}
            {persistant === false && ' · le navigateur peut effacer les photos si la place manque'}
          </p>
          <p>
            <Link to={`/collecte/${id}/photos`}>
              Mes photos ({mesure.photos})
            </Link>
            {compteurs && mesure.photos > 0 && (
              <>
                {' '}
                : <TexteEnvoi compteurs={compteurs} /> <BoutonReessayer campagne={campagne.id} compteurs={compteurs} />
              </>
            )}
          </p>
          <AlerteSession expiree={sessionExpiree} />

          {!window.isSecureContext && (
            <p className="alerte">La caméra et le GPS exigent HTTPS : ouvrez l'application par son adresse sécurisée.</p>
          )}
          {erreur && (
            <p className="alerte" role="alert">
              {erreur}
            </p>
          )}
          <button type="button" className="principal grand" disabled={!pret || occupe} onClick={demarrer}>
            {occupe ? 'Démarrage…' : 'Démarrer la collecte'}
          </button>
        </section>
      )}

      {enCollecte && (
        <>
          <div className="collecte-hud">
            <span className={position && !precisionOk ? 'hud-ko' : ''}>
              GPS ±{nombre(position?.precisionM)} m
            </span>
            <span>{nombre(vitesse)} km/h</span>
            <span>
              <strong>{mesure.photos}</strong> photo{mesure.photos > 1 ? 's' : ''}
              {mesure.manquees > 0 && <span className="hud-ko"> ({mesure.manquees} manquée{mesure.manquees > 1 ? 's' : ''})</span>}
            </span>
            {compteurs && <TexteEnvoi compteurs={compteurs} />}
            {sessionExpiree && <span className="hud-ko">session expirée : photos gardées sur le téléphone</span>}
            {simulation && <span className="hud-sim">SIMULATION</span>}
            <span>
              prochaine photo dans <strong>{nombre(mesure.prochaineM)}</strong> m
            </span>
            {erreurGps && <span className="hud-ko">{erreurGps}</span>}
          </div>

          <div className="collecte-boutons">
            <BoutonReessayer campagne={campagne.id} compteurs={compteurs} grand />
            {etat === 'en_cours' && (
              <button type="button" className="grand" onClick={mettreEnPause}>
                Pause
              </button>
            )}
            {etat === 'pause' && !confirmerArret && (
              <button type="button" className="principal grand" onClick={reprendre}>
                Reprendre
              </button>
            )}
            <button type="button" className="danger grand" onClick={demanderArret}>
              Arrêter
            </button>
          </div>

          {etat === 'pause' && cause === 'arriere_plan' && !confirmerArret && (
            <div className="collecte-voile" role="alertdialog" aria-label="Collecte en pause">
              <p>Collecte en pause. Reprendre ?</p>
              {erreur && <p className="alerte">{erreur}</p>}
              <button type="button" className="principal grand" onClick={reprendre}>
                Reprendre
              </button>
            </div>
          )}

          {confirmerArret && (
            <div className="collecte-voile" role="alertdialog" aria-label="Fin de la collecte">
              <p>La campagne est-elle terminée ?</p>
              {compteurs && compteurs.aEnvoyer + compteurs.echec > 0 && (
                <p>
                  {compteurs.aEnvoyer + compteurs.echec} photo(s) restent à envoyer. Gardez l’application ouverte : l’envoi continue, et
                  vos photos restent dans « Mes campagnes ».
                </p>
              )}
              {erreur && (
                <p className="alerte" role="alert">
                  {erreur}
                </p>
              )}
              <div className="collecte-choix">
                <button type="button" className="principal grand" disabled={occupe} onClick={() => terminer(true)}>
                  Oui
                </button>
                <button type="button" className="grand" disabled={occupe} onClick={() => terminer(false)}>
                  Non
                </button>
                <button type="button" className="grand" disabled={occupe} onClick={annulerArret}>
                  Annuler
                </button>
              </div>
              <p className="discret">« Non » garde la campagne en cours : vous pourrez la reprendre plus tard.</p>
            </div>
          )}

          {portrait && (
            <div className="collecte-portrait" role="alert">
              <p>Tournez le téléphone</p>
              <p className="discret">La collecte est suspendue tant qu'il est en portrait : aucune photo n'est prise.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
