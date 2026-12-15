/**
 * Stockage des photos sur le téléphone, dans IndexedDB (US-108) : image + miniature + métadonnées,
 * statut « à envoyer ». L'envoi au serveur est l'affaire d'US-109 : rien ne sort du téléphone ici.
 */
import type { MetadonneesPhoto } from '@irap/shared';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { PositionGps } from './declencheur';

export type StatutPhoto = 'a_envoyer';

export interface PhotoStockee {
  clientId: string;
  /** Copie de metadonnees.campagne, pour l'index IndexedDB. */
  campagne: string;
  statut: StatutPhoto;
  metadonnees: MetadonneesPhoto;
  image: Blob;
  miniature: Blob;
  largeur: number;
  hauteur: number;
}

interface SchemaBase extends DBSchema {
  photos: {
    key: string;
    value: PhotoStockee;
    indexes: { campagne: string };
  };
}

const NOM_BASE = 'irap-collecte';
const VERSION_BASE = 1;

export type BasePhotos = IDBPDatabase<SchemaBase>;

export function ouvrirBase(nom = NOM_BASE): Promise<BasePhotos> {
  return openDB<SchemaBase>(nom, VERSION_BASE, {
    upgrade(db) {
      const photos = db.createObjectStore('photos', { keyPath: 'clientId' });
      photos.createIndex('campagne', 'campagne');
    },
  });
}

/** Métadonnées d'une photo prise à une position GPS : null pour tout ce que le GPS ne donne pas. */
export function construireMetadonnees(
  contexte: { campagne: string; route: string; clientId?: string },
  position: PositionGps,
): MetadonneesPhoto {
  const fini = (n: number | null): number | null => (n === null || !Number.isFinite(n) ? null : n);
  const vitesseMs = fini(position.vitesseMs);
  return {
    clientId: contexte.clientId ?? crypto.randomUUID(),
    campagne: contexte.campagne,
    route: contexte.route,
    lat: position.lat,
    lon: position.lon,
    precisionM: position.precisionM,
    capDeg: fini(position.capDeg),
    vitesseKmh: vitesseMs === null ? null : vitesseMs * 3.6,
    prisLe: new Date(position.horodatage).toISOString(),
  };
}

export class StockagePhotos {
  private base: Promise<BasePhotos> | null = null;

  constructor(private readonly nom = NOM_BASE) {}

  private ouvrir(): Promise<BasePhotos> {
    this.base ??= ouvrirBase(this.nom);
    return this.base;
  }

  async ajouter(
    metadonnees: MetadonneesPhoto,
    images: { image: Blob; miniature: Blob; largeur: number; hauteur: number },
  ): Promise<PhotoStockee> {
    const photo: PhotoStockee = {
      clientId: metadonnees.clientId,
      campagne: metadonnees.campagne,
      statut: 'a_envoyer',
      metadonnees,
      ...images,
    };
    await (await this.ouvrir()).add('photos', photo);
    return photo;
  }

  /** Photos d'une campagne, de la plus ancienne à la plus récente. */
  async lister(campagne: string): Promise<PhotoStockee[]> {
    const photos = await (await this.ouvrir()).getAllFromIndex('photos', 'campagne', campagne);
    return photos.sort((a, b) => a.metadonnees.prisLe.localeCompare(b.metadonnees.prisLe));
  }

  async compter(campagne: string): Promise<number> {
    return (await this.ouvrir()).countFromIndex('photos', 'campagne', campagne);
  }

  async lire(clientId: string): Promise<PhotoStockee | undefined> {
    return (await this.ouvrir()).get('photos', clientId);
  }

  async fermer(): Promise<void> {
    if (!this.base) return;
    (await this.base).close();
    this.base = null;
  }
}

/** Le stockage de l'application (une seule base par navigateur). */
export const stockagePhotos = new StockagePhotos();

export interface EspaceStockage {
  utiliseOctets: number | null;
  quotaOctets: number | null;
  /** Le navigateur promet-il de ne pas effacer les photos de lui-même ? */
  persistant: boolean | null;
}

/** Demande au navigateur de ne pas effacer les photos quand le téléphone manque de place. */
export async function demanderPersistance(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try {
    return (await navigator.storage.persisted?.()) || (await navigator.storage.persist());
  } catch {
    return null;
  }
}

export async function lireEspace(): Promise<EspaceStockage> {
  const estimation = await navigator.storage?.estimate?.().catch(() => undefined);
  const persistant = (await navigator.storage?.persisted?.().catch(() => undefined)) ?? null;
  return {
    utiliseOctets: estimation?.usage ?? null,
    quotaOctets: estimation?.quota ?? null,
    persistant,
  };
}

/** « 12,4 Mo utilisés · 8,1 Go restants », ou rien si le navigateur ne donne pas l'estimation. */
export function resumeEspace(e: EspaceStockage, formater: (octets: number) => string): string | null {
  if (e.utiliseOctets === null || e.quotaOctets === null) return null;
  const restant = Math.max(0, e.quotaOctets - e.utiliseOctets);
  return `${formater(e.utiliseOctets)} utilisés · ${formater(restant)} restants`;
}
