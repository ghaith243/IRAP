/**
 * Métadonnées d'une photo prise par le téléphone (US-108).
 * Les noms sont ceux du modèle Photo de l'API (clientId, campagne, precisionM, capDeg, vitesseKmh, prisLe) :
 * l'envoi au serveur (US-109) n'aura qu'à les transmettre. lat et lon deviennent la `position` GeoJSON côté
 * API, et `route` n'existe pas dans le modèle Photo (elle se déduit de la campagne) : le téléphone la garde
 * pour afficher la photo même hors connexion.
 */
export interface MetadonneesPhoto {
  /** Identifiant créé par le téléphone (crypto.randomUUID) : rend l'envoi idempotent. */
  clientId: string;
  /** Identifiant de la campagne. */
  campagne: string;
  /** Identifiant de la route de la campagne. */
  route: string;
  lat: number;
  lon: number;
  /** Précision de la position GPS, en mètres. */
  precisionM: number;
  /** Cap en degrés (0 = nord), null si le GPS n'en donne pas. */
  capDeg: number | null;
  /** Vitesse en km/h, null si le GPS n'en donne pas. */
  vitesseKmh: number | null;
  /** Instant de la prise de vue, ISO 8601. */
  prisLe: string;
}

/** Taille maximale d'une image et de sa miniature, en octets (une photo de 1280 px pèse environ 200 à 400 Ko). */
export const TAILLE_MAX_IMAGE = 10 * 1024 * 1024;

/**
 * Accusé de réception de POST /campaigns/:id/photos (US-109) : 201 à la première réception,
 * 200 si cette photo (même clientId) était déjà reçue. Le téléphone peut alors libérer son image.
 */
export interface AccusePhoto {
  photoId: string;
  clientId: string;
  /** Segment de 100 m de la photo ; null si elle est hors itinéraire. */
  segment: string | null;
}

/** Une photo reçue par le serveur, pour la carte et la visionneuse (GET /campaigns/:id/photos, US-111). */
export interface PhotoCampagne {
  id: string;
  lat: number;
  lon: number;
  /** null si la photo est hors itinéraire. */
  pk: number | null;
  segment: { numero: number; pkDebut: number; pkFin: number } | null;
  horsItineraire: boolean;
  precisionM: number | null;
  capDeg: number | null;
  vitesseKmh: number | null;
  /** Date et heure de la prise, ISO 8601. */
  prisLe: string;
}

/**
 * Ordre de la visionneuse : celui de la route telle qu'on la parcourt (PK croissants à l'aller, décroissants au retour),
 * puis l'heure de prise. Les photos hors itinéraire, qui n'ont pas de PK, sont à la fin.
 */
export function trierPhotos<T extends { pk: number | null; prisLe: string }>(photos: readonly T[], sens: 'aller' | 'retour'): T[] {
  const signe = sens === 'aller' ? 1 : -1;
  return [...photos].sort((a, b) => {
    if (a.pk === null || b.pk === null) {
      if (a.pk === b.pk) return a.prisLe.localeCompare(b.prisLe);
      return a.pk === null ? 1 : -1;
    }
    return signe * (a.pk - b.pk) || a.prisLe.localeCompare(b.prisLe);
  });
}
