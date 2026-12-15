/**
 * Sources matérielles de la collecte : GPS et caméra. Derrière une interface, pour que le mode
 * simulation (US-107) puisse les remplacer sans toucher à l'écran de collecte.
 */
import { capturerImage, type ImageCapturee } from './capture';
import type { PositionGps } from './declencheur';

export interface SourceGps {
  /** Commence à émettre des positions. onErreur reçoit un message lisible. */
  demarrer(surPosition: (p: PositionGps) => void, surErreur: (message: string) => void): void;
  arreter(): void;
  /** Appelé quand la collecte démarre. Sert au faux GPS de la simulation, qui ne se met en route qu'à ce moment. */
  collecteDemarree?(): void;
}

export interface SourceCamera {
  /** Ouvre la caméra et l'affiche dans l'élément vidéo. Lève une erreur au message lisible. */
  demarrer(video: HTMLVideoElement): Promise<void>;
  arreter(): void;
  /** La caméra fournit-elle encore des images (elle peut être coupée en arrière-plan) ? */
  actif(): boolean;
  /** Prend une image du flux, sans appui : 1280 px de large au plus, JPEG qualité 0,8, et sa miniature. */
  capturer(): Promise<ImageCapturee>;
}

const MESSAGES_GPS: Record<number, string> = {
  1: 'Position refusée : autorisez la localisation pour ce site dans le navigateur.',
  2: 'Position indisponible : le GPS ne trouve pas de signal.',
  3: 'Pas de nouvelle position depuis 15 s.',
};

/** Nombre valide, sinon null : le navigateur renvoie parfois NaN pour la vitesse ou le cap. */
const valide = (n: number | null): number | null => (n === null || !Number.isFinite(n) ? null : n);

export function gpsReel(): SourceGps {
  let surveillance: number | null = null;
  return {
    demarrer(surPosition, surErreur) {
      if (!('geolocation' in navigator)) {
        surErreur("Ce navigateur n'a pas de GPS.");
        return;
      }
      surveillance = navigator.geolocation.watchPosition(
        (p) =>
          surPosition({
            lat: p.coords.latitude,
            lon: p.coords.longitude,
            precisionM: p.coords.accuracy,
            vitesseMs: valide(p.coords.speed),
            capDeg: valide(p.coords.heading),
            horodatage: p.timestamp,
          }),
        (e) => surErreur(MESSAGES_GPS[e.code] ?? 'Erreur GPS.'),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
      );
    },
    arreter() {
      if (surveillance !== null) navigator.geolocation.clearWatch(surveillance);
      surveillance = null;
    },
  };
}

/** Message lisible pour une erreur de getUserMedia. */
export function messageCamera(e: unknown): string {
  const nom = (e as { name?: string } | null)?.name;
  if (nom === 'NotAllowedError') return 'Caméra refusée : autorisez la caméra pour ce site dans le navigateur.';
  if (nom === 'NotFoundError') return 'Aucune caméra trouvée sur cet appareil.';
  if (nom === 'NotReadableError') return 'La caméra est utilisée par une autre application.';
  return `Caméra indisponible : ${(e as Error | null)?.message ?? 'erreur inconnue'}`;
}

export function cameraReelle(): SourceCamera {
  let flux: MediaStream | null = null;
  let affichage: HTMLVideoElement | null = null;
  return {
    async demarrer(video) {
      affichage = video;
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Ce navigateur ne peut pas ouvrir la caméra (HTTPS requis).');
      }
      try {
        flux = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        video.srcObject = flux;
        await video.play();
      } catch (e) {
        flux?.getTracks().forEach((t) => t.stop());
        flux = null;
        throw new Error(messageCamera(e), { cause: e });
      }
    },
    arreter() {
      flux?.getTracks().forEach((t) => t.stop());
      flux = null;
    },
    actif() {
      return flux?.getVideoTracks().some((t) => t.readyState === 'live') ?? false;
    },
    async capturer() {
      const v = affichage;
      if (!v || v.readyState < 2 || v.videoWidth === 0) throw new Error('Caméra pas prête');
      return capturerImage(v, v.videoWidth, v.videoHeight);
    },
  };
}
