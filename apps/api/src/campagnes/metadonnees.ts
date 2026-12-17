/** Contrôle des métadonnées d'une photo envoyée par le téléphone (US-109). */
import type { MetadonneesPhoto } from '@irap/shared';
import type { Champs } from './validation';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const entre = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;

export type DonneesPhoto = Omit<MetadonneesPhoto, 'campagne' | 'route' | 'prisLe'> & { prisLe: Date };

/**
 * `texte` : le champ « metadonnees » du formulaire, en JSON. `campagne` : celle de l'adresse, qui doit être la même.
 * Le clientId sert de nom de fichier : seul un UUID est accepté.
 */
export function lireMetadonnees(texte: unknown, campagne: string): { donnees: DonneesPhoto } | { champs: Champs } {
  let m: Record<string, unknown>;
  try {
    const lu: unknown = JSON.parse(String(texte));
    if (typeof lu !== 'object' || lu === null || Array.isArray(lu)) throw new Error('objet attendu');
    m = lu as Record<string, unknown>;
  } catch {
    return { champs: { metadonnees: 'Un objet JSON est attendu' } };
  }

  const champs: Champs = {};
  if (typeof m.clientId !== 'string' || !UUID.test(m.clientId)) champs.clientId = 'Un identifiant UUID est attendu';
  if (m.campagne !== campagne) champs.campagne = 'La photo n’appartient pas à cette campagne';
  if (!entre(m.lat, -90, 90)) champs.lat = 'Une latitude est attendue';
  if (!entre(m.lon, -180, 180)) champs.lon = 'Une longitude est attendue';
  if (!entre(m.precisionM, 0, 100_000)) champs.precisionM = 'Une précision en mètres est attendue';
  if (m.capDeg !== null && !entre(m.capDeg, 0, 360)) champs.capDeg = 'Un cap de 0 à 360 degrés est attendu, ou null';
  if (m.vitesseKmh !== null && !entre(m.vitesseKmh, 0, 500)) champs.vitesseKmh = 'Une vitesse en km/h est attendue, ou null';
  const prisLe = typeof m.prisLe === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(m.prisLe) ? new Date(m.prisLe) : null;
  if (!prisLe || Number.isNaN(prisLe.getTime())) champs.prisLe = 'Une date ISO 8601 est attendue';
  if (Object.keys(champs).length > 0) return { champs };

  return {
    donnees: {
      clientId: (m.clientId as string).toLowerCase(),
      lat: m.lat as number,
      lon: m.lon as number,
      precisionM: m.precisionM as number,
      capDeg: m.capDeg as number | null,
      vitesseKmh: m.vitesseKmh as number | null,
      prisLe: prisLe!,
    },
  };
}

/** Un fichier JPEG commence toujours par FF D8 FF, quel que soit le type annoncé par le client. */
export function estJpeg(contenu: Buffer | undefined): contenu is Buffer {
  return contenu !== undefined && contenu.length > 3 && contenu[0] === 0xff && contenu[1] === 0xd8 && contenu[2] === 0xff;
}
