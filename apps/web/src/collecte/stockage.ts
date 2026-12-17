/**
 * Stockage des photos sur le téléphone, dans IndexedDB (US-108) : image + miniature + métadonnées,
 * statut d'envoi (US-109). L'envoi lui-même est dans envoi.ts ; l'image n'est libérée qu'après l'accusé du serveur.
 */
import type { MetadonneesPhoto } from '@irap/shared';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { PositionGps } from './declencheur';

/**
 * a_envoyer : jamais essayée. echec : dernier essai raté, un nouvel essai est automatique.
 * refusee : le serveur l'a refusée, seul le bouton « Réessayer » la renvoie. envoyee : accusé reçu.
 */
export type StatutPhoto = 'a_envoyer' | 'echec' | 'refusee' | 'envoyee';

export interface PhotoStockee {
  clientId: string;
  /** Copie de metadonnees.campagne, pour l'index IndexedDB. */
  campagne: string;
  statut: StatutPhoto;
  metadonnees: MetadonneesPhoto;
  /** Nombre d'essais d'envoi ratés. */
  tentatives: number;
  /** Pourquoi le dernier envoi a raté. */
  erreur: string | null;
  /** null une fois la photo reçue par le serveur : la place est libérée, la miniature reste. */
  image: Blob | null;
  miniature: Blob;
  largeur: number;
  hauteur: number;
}

/** Photos d'une campagne par état d'envoi. `echec` réunit les échecs et les refus. */
export interface CompteursEnvoi {
  aEnvoyer: number;
  echec: number;
  envoyees: number;
}

interface SchemaBase extends DBSchema {
  photos: {
    key: string;
    value: PhotoStockee;
    indexes: { campagne: string; campagne_statut: [string, string]; file: [string, number, string] };
  };
}

const NOM_BASE = 'irap-collecte';
const VERSION_BASE = 2;

export type BasePhotos = IDBPDatabase<SchemaBase>;

export function ouvrirBase(nom = NOM_BASE): Promise<BasePhotos> {
  return openDB<SchemaBase>(nom, VERSION_BASE, {
    async upgrade(db, ancienne, _nouvelle, tx) {
      if (ancienne < 1) db.createObjectStore('photos', { keyPath: 'clientId' }).createIndex('campagne', 'campagne');
      if (ancienne < 2) {
        const photos = tx.objectStore('photos');
        photos.createIndex('campagne_statut', ['campagne', 'statut']);
        // Ordre d'envoi : les photos les moins essayées d'abord, puis les plus anciennes.
        photos.createIndex('file', ['statut', 'tentatives', 'metadonnees.prisLe']);
        // Les photos prises avant US-109 entrent dans la file.
        for (let c = await photos.openCursor(); c; c = await c.continue()) await c.update({ ...c.value, tentatives: 0, erreur: null });
      }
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
      tentatives: 0,
      erreur: null,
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

  async compteurs(campagne: string): Promise<CompteursEnvoi> {
    const db = await this.ouvrir();
    const n = (s: StatutPhoto) => db.countFromIndex('photos', 'campagne_statut', [campagne, s]);
    const [aEnvoyer, echec, refusee, envoyees] = await Promise.all([n('a_envoyer'), n('echec'), n('refusee'), n('envoyee')]);
    return { aEnvoyer, echec: echec + refusee, envoyees };
  }

  /** Identifiants des campagnes qui ont des photos sur ce téléphone. */
  async campagnes(): Promise<string[]> {
    const ids: string[] = [];
    const index = (await this.ouvrir()).transaction('photos').store.index('campagne');
    for (let c = await index.openKeyCursor(null, 'nextunique'); c; c = await c.continue()) ids.push(c.key);
    return ids;
  }

  /** Prochaine photo à envoyer : d'abord celles jamais essayées, puis les échecs. Les refus attendent « Réessayer ». */
  async prochaine(): Promise<PhotoStockee | null> {
    const index = (await this.ouvrir()).transaction('photos').store.index('file');
    for (const statut of ['a_envoyer', 'echec'] as const) {
      const c = await index.openCursor(IDBKeyRange.bound([statut], [statut, []]));
      if (c) return c.value;
    }
    return null;
  }

  private async modifier(clientId: string, changement: (p: PhotoStockee) => Partial<PhotoStockee>): Promise<void> {
    const tx = (await this.ouvrir()).transaction('photos', 'readwrite');
    const photo = await tx.store.get(clientId);
    if (photo) await tx.store.put({ ...photo, ...changement(photo) });
    await tx.done;
  }

  /** Accusé reçu : l'image est libérée, la miniature et les métadonnées restent pour « Mes photos ». */
  marquerEnvoyee(clientId: string): Promise<void> {
    return this.modifier(clientId, () => ({ statut: 'envoyee', erreur: null, image: null }));
  }

  marquerEchec(clientId: string, erreur: string, refusee: boolean): Promise<void> {
    return this.modifier(clientId, (p) => ({ statut: refusee ? 'refusee' : 'echec', erreur, tentatives: p.tentatives + 1 }));
  }

  /** Remet dans la file toutes les photos en échec ou refusées d'une campagne. */
  async remettreAEnvoyer(campagne: string): Promise<void> {
    const tx = (await this.ouvrir()).transaction('photos', 'readwrite');
    for (const statut of ['echec', 'refusee'] as const) {
      for (const photo of await tx.store.index('campagne_statut').getAll([campagne, statut])) {
        await tx.store.put({ ...photo, statut: 'a_envoyer', tentatives: 0, erreur: null });
      }
    }
    await tx.done;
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
