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
