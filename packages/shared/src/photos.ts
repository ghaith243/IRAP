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
  /** Segment de 100 m de la photo ; null tant que le rattachement (US-110) n'existe pas. */
  segment: string | null;
}
