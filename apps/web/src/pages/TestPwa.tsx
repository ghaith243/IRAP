/**
 * Page de test de la collecte (story TS-03), à ouvrir sur un vrai téléphone en HTTPS.
 * Elle vérifie ce dont F1 aura besoin : capture d'image du flux caméra sans appui,
 * GPS (position, précision, vitesse, cap), écran maintenu allumé, photo tous les X mètres.
 * Les photos restent dans le téléphone : rien n'est envoyé au serveur à ce stade.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Declencheur, type PositionGps, type ResultatPosition } from '../collecte/declencheur';

type Etat = 'arrete' | 'en_cours' | 'pause';
type EtatEcran = 'non_supporte' | 'actif' | 'inactif';

const MESSAGES_GPS: Record<number, string> = {
  1: 'autorisation refusée',
  2: 'position indisponible',
  3: 'pas de nouvelle position depuis 15 s',
};

const RAISONS: Record<NonNullable<ResultatPosition['raison']>, string> = {
  pause: 'en pause, non comptée',
  imprecise: 'trop imprécise, ignorée',
  arret: 'véhicule à l’arrêt, distance non comptée',
};

const fmt = (n: number | null | undefined, decimales = 0) =>
  n === null || n === undefined || Number.isNaN(n) ? '—' : n.toFixed(decimales).replace('.', ',');

export function TestPwa() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const surveillance = useRef<number | null>(null);
  const verrou = useRef<WakeLockSentinel | null>(null);
  const declencheur = useRef<Declencheur | null>(null);
  const derniereUrl = useRef<string | null>(null);
  const precisions = useRef<number[]>([]);
  const ignorees = useRef(0);
  const debut = useRef(0);

  const [etat, setEtat] = useState<Etat>('arrete');
  const [pasM, setPasM] = useState(100);
  const [gps, setGps] = useState<{ pos: PositionGps; r: ResultatPosition } | null>(null);
  const [compteur, setCompteur] = useState({ nombre: 0, octets: 0 });
  const [derniere, setDerniere] = useState<string | null>(null);
  const [resolution, setResolution] = useState<string | null>(null);
  const [ecran, setEcran] = useState<EtatEcran>(() => ('wakeLock' in navigator ? 'inactif' : 'non_supporte'));
  const [journal, setJournal] = useState<string[]>([]);
  const [rapport, setRapport] = useState<string | null>(null);

  const installee =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const https = window.isSecureContext;

  const noter = useCallback((message: string) => {
    const heure = new Date().toLocaleTimeString('fr-FR');
    setJournal((j) => {
      // Un même message répété (ex. GPS sans nouvelle position) n'est noté qu'une fois de suite.
      if (j[0]?.endsWith(` · ${message}`)) return j;
      return [`${heure} · ${message}`, ...j].slice(0, 40);
    });
  }, []);

  const capturer = useCallback(
    (pos: PositionGps) => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) {
        noter('Caméra pas prête : photo manquée');
        return;
      }
      // Même règle que la collecte réelle : 1280 px de large au plus, JPEG qualité 0,8.
      const largeur = Math.min(1280, video.videoWidth);
      const hauteur = Math.round((video.videoHeight * largeur) / video.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = largeur;
      canvas.height = hauteur;
      canvas.getContext('2d')?.drawImage(video, 0, 0, largeur, hauteur);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            noter('Échec de la compression JPEG');
            return;
          }
          if (derniereUrl.current) URL.revokeObjectURL(derniereUrl.current);
          derniereUrl.current = URL.createObjectURL(blob);
          setDerniere(derniereUrl.current);
          setCompteur((c) => ({ nombre: c.nombre + 1, octets: c.octets + blob.size }));
          noter(`Photo ${largeur}×${hauteur}, ${Math.round(blob.size / 1024)} Ko, précision GPS ${Math.round(pos.precisionM)} m`);
        },
        'image/jpeg',
        0.8,
      );
    },
    [noter],
  );

  const demanderEcranAllume = useCallback(async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      const sentinelle = await navigator.wakeLock.request('screen');
      verrou.current = sentinelle;
      setEcran('actif');
      sentinelle.addEventListener('release', () => {
        verrou.current = null;
        setEcran('inactif');
      });
      noter('Écran maintenu allumé');
    } catch (e) {
      noter(`Écran allumé refusé : ${(e as Error).message}`);
    }
  }, [noter]);

  const surPosition = useCallback(
    (p: GeolocationPosition) => {
      const d = declencheur.current;
      if (!d) return;
      const pos: PositionGps = {
        lat: p.coords.latitude,
        lon: p.coords.longitude,
        precisionM: p.coords.accuracy,
        vitesseMs: p.coords.speed,
        capDeg: p.coords.heading,
        horodatage: p.timestamp,
      };
      precisions.current.push(pos.precisionM);
      const r = d.ajouter(pos);
      if (r.raison === 'imprecise') ignorees.current += 1;
      setGps({ pos, r });
      if (r.declenche) capturer(pos);
    },
    [capturer],
  );

  const arreter = useCallback(() => {
    if (surveillance.current !== null) navigator.geolocation.clearWatch(surveillance.current);
    surveillance.current = null;
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
    void verrou.current?.release();
    verrou.current = null;
    declencheur.current = null;
    setEtat('arrete');
  }, []);

  async function demarrer() {
    setRapport(null);
    if (!https) {
      noter('HTTPS requis : le navigateur bloque la caméra et le GPS en HTTP');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      flux.current = s;
      const video = videoRef.current;
      if (video) {
        video.srcObject = s;
        await video.play();
      }
      const reglages = s.getVideoTracks()[0]?.getSettings();
      setResolution(reglages?.width ? `${reglages.width} × ${reglages.height}` : 'inconnue');
      noter('Caméra ouverte');
    } catch (e) {
      noter(`Caméra refusée ou absente : ${(e as Error).message}`);
      return;
    }

    await demanderEcranAllume();
    declencheur.current = new Declencheur(pasM, 20);
    precisions.current = [];
    ignorees.current = 0;
    debut.current = Date.now();
    setCompteur({ nombre: 0, octets: 0 });
    surveillance.current = navigator.geolocation.watchPosition(
      surPosition,
      (err) => noter(`GPS : ${MESSAGES_GPS[err.code] ?? 'erreur'}${err.message ? ` (${err.message})` : ''}`),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
    setEtat('en_cours');
    noter(`Test démarré : une photo tous les ${pasM} m`);
  }

  function mettreEnPause() {
    declencheur.current?.pause();
    setEtat('pause');
    noter('Pause');
  }

  function reprendre() {
    declencheur.current?.reprendre();
    setEtat('en_cours');
    noter('Reprise');
  }

  function genererRapport() {
    const triees = [...precisions.current].sort((a, b) => a - b);
    const mediane = triees.length ? triees[Math.floor(triees.length / 2)] : null;
    const minutes = debut.current ? Math.round((Date.now() - debut.current) / 60000) : 0;
    const lignes = [
      `Rapport du test PWA (TS-03) – ${new Date().toLocaleString('fr-FR')}`,
      `Navigateur : ${navigator.userAgent}`,
      `HTTPS : ${https ? 'oui' : 'non'} · installée sur l'écran d'accueil : ${installee ? 'oui' : 'non'}`,
      `Caméra : ${resolution ?? 'non ouverte'}`,
      `Écran maintenu allumé : ${ecran === 'non_supporte' ? 'non pris en charge' : ecran}`,
      `Durée : ${minutes} min · pas : ${pasM} m`,
      `Photos : ${compteur.nombre}, taille moyenne ${compteur.nombre ? Math.round(compteur.octets / compteur.nombre / 1024) : 0} Ko`,
      `Positions GPS reçues : ${triees.length}, précision médiane ${fmt(mediane)} m, ignorées car imprécises : ${ignorees.current}`,
      '',
      'Journal :',
      ...journal,
    ];
    const texte = lignes.join('\n');
    setRapport(texte);
    navigator.clipboard?.writeText(texte).then(
      () => noter('Rapport copié dans le presse-papiers'),
      () => noter('Copie impossible : sélectionnez le texte du rapport'),
    );
  }

  // L'écran allumé est perdu quand l'application passe en arrière-plan : on le redemande au retour.
  useEffect(() => {
    function auRetour() {
      if (document.visibilityState === 'visible' && etat !== 'arrete' && verrou.current === null) {
        void demanderEcranAllume();
      }
    }
    document.addEventListener('visibilitychange', auRetour);
    return () => document.removeEventListener('visibilitychange', auRetour);
  }, [etat, demanderEcranAllume]);

  // Tout couper si l'on quitte la page.
  useEffect(() => arreter, [arreter]);

  const vitesseKmh = gps?.pos.vitesseMs != null ? gps.pos.vitesseMs * 3.6 : null;

  return (
    <section className="test-pwa">
      <h1>Test de la collecte sur téléphone</h1>
      <p className="discret">Story TS-03 · à faire en HTTPS, application installée sur l'écran d'accueil.</p>

      <ul className="environnement">
        <li className={https ? 'ok' : 'ko'}>HTTPS : {https ? 'oui' : 'non'}</li>
        <li className={installee ? 'ok' : 'ko'}>Installée : {installee ? 'oui' : 'non'}</li>
        <li className={ecran === 'actif' ? 'ok' : 'ko'}>
          Écran allumé : {ecran === 'non_supporte' ? 'non pris en charge' : ecran}
        </li>
        <li>Caméra : {resolution ?? '—'}</li>
      </ul>

      <div className="video">
        <video ref={videoRef} playsInline muted autoPlay />
      </div>

      <div className="mesures">
        <div>
          <strong>{compteur.nombre}</strong>
          <span>photos</span>
        </div>
        <div>
          <strong>{fmt(gps?.r.prochaineDansM)}</strong>
          <span>m avant la prochaine</span>
        </div>
        <div>
          <strong>{fmt(gps?.pos.precisionM)}</strong>
          <span>m de précision GPS</span>
        </div>
        <div>
          <strong>{fmt(vitesseKmh)}</strong>
          <span>km/h</span>
        </div>
        <div>
          <strong>{fmt(gps?.pos.capDeg)}</strong>
          <span>° de cap</span>
        </div>
        <div>
          <strong>{compteur.nombre ? Math.round(compteur.octets / compteur.nombre / 1024) : '—'}</strong>
          <span>Ko par photo</span>
        </div>
      </div>
      {gps?.r.raison && <p className="discret">Dernière position : {RAISONS[gps.r.raison]}</p>}

      <div className="boutons">
        {etat === 'arrete' && (
          <>
            <label>
              Une photo tous les
              <input
                type="number"
                min={5}
                max={1000}
                value={pasM}
                onChange={(e) => setPasM(Math.max(5, Number(e.target.value) || 100))}
              />
              m
            </label>
            <button className="principal" onClick={demarrer}>
              Démarrer le test
            </button>
          </>
        )}
        {etat === 'en_cours' && <button onClick={mettreEnPause}>Pause</button>}
        {etat === 'pause' && <button onClick={reprendre}>Reprendre</button>}
        {etat !== 'arrete' && (
          <button className="danger" onClick={arreter}>
            Arrêter
          </button>
        )}
      </div>

      {derniere && (
        <figure className="derniere">
          <img src={derniere} alt="Dernière photo capturée" />
          <figcaption>
            Dernière photo · <a href={derniere} download="test-pwa.jpg">télécharger</a>
          </figcaption>
        </figure>
      )}

      <div className="boutons">
        <button onClick={genererRapport} disabled={journal.length === 0}>
          Copier le rapport
        </button>
      </div>
      {rapport && <textarea className="rapport" readOnly value={rapport} rows={12} />}

      <details>
        <summary>Déroulé du test</summary>
        <ol>
          <li>Installer l'application : Chrome → menu ⋮ → Installer ; iPhone : Safari → Partager → Sur l'écran d'accueil.</li>
          <li>L'ouvrir depuis son icône, aller sur « Test PWA ».</li>
          <li>À pied, régler 10 m ; en voiture (passager), garder 100 m. Démarrer et autoriser caméra et position.</li>
          <li>Laisser tourner 30 min : l'écran doit rester allumé et les photos s'enchaîner.</li>
          <li>Copier le rapport et le coller dans le compte rendu de la story TS-03 (Android et iPhone).</li>
        </ol>
      </details>

      <h2>Journal</h2>
      <ol className="journal">
        {journal.map((ligne, i) => (
          <li key={`${i}-${ligne}`}>{ligne}</li>
        ))}
      </ol>
    </section>
  );
}
