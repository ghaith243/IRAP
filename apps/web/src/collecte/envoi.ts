/**
 * Envoi des photos au serveur (US-109), une par une, en arrière-plan.
 *
 * - La photo reste sur le téléphone jusqu'à l'accusé de réception. Un accusé perdu n'est pas grave : la photo est
 *   renvoyée, et le serveur reconnaît son clientId.
 * - Réseau coupé ou serveur en panne : la photo est « en échec » et la file réessaie seule, de plus en plus espacée
 *   (5 s, 15 s, 45 s, puis toutes les 60 s), ou tout de suite au retour du réseau ou avec « Réessayer ».
 * - Refus du serveur (campagne fermée, autre compte…) : réessayer seul ne sert à rien, la file passe à la suivante.
 * - Session expirée : la file s'arrête sans interrompre la collecte, et l'écran demande de se reconnecter.
 */
import type { AccusePhoto } from '@irap/shared';
import { ErreurApi, appelApi } from '../api';
import { stockagePhotos, type PhotoStockee, type StockagePhotos } from './stockage';

export const DELAIS_MS = [5_000, 15_000, 45_000, 60_000] as const;
const DELAI_REPONSE_MS = 60_000;
const REFUS = [400, 403, 404, 409, 413, 415];

export interface EtatEnvoi {
  /** Change à chaque photo traitée : les écrans relisent alors leurs compteurs. */
  version: number;
  sessionExpiree: boolean;
}

export async function envoyerPhoto(photo: PhotoStockee): Promise<void> {
  if (!photo.image) throw new Error('Image absente du téléphone');
  const corps = new FormData();
  corps.append('metadonnees', JSON.stringify(photo.metadonnees));
  corps.append('image', photo.image, 'image.jpg');
  corps.append('miniature', photo.miniature, 'miniature.jpg');
  const accuse = await appelApi<AccusePhoto>(`/campaigns/${photo.campagne}/photos`, {
    methode: 'POST',
    corps,
    signal: AbortSignal.timeout(DELAI_REPONSE_MS),
    garderEcranSi401: true,
  });
  // Une réponse 200 qui n'est pas notre accusé (portail Wi-Fi…) ne doit pas faire oublier la photo.
  if (accuse?.clientId !== photo.clientId) throw new Error('Accusé de réception invalide');
}

type Stockage = Pick<StockagePhotos, 'prochaine' | 'marquerEnvoyee' | 'marquerEchec' | 'remettreAEnvoyer'>;

export class FileEnvoi {
  private etat: EtatEnvoi = { version: 0, sessionExpiree: false };
  private readonly abonnes = new Set<() => void>();
  private enCours = false;
  /** Demandé pendant un passage : en refaire un juste après. */
  private encore = false;
  private minuteur: ReturnType<typeof setTimeout> | null = null;
  private echecsDeSuite = 0;

  constructor(
    private readonly stockage: Stockage,
    private readonly envoyer: (photo: PhotoStockee) => Promise<void> = envoyerPhoto,
  ) {}

  readonly abonner = (rappel: () => void): (() => void) => {
    this.abonnes.add(rappel);
    return () => this.abonnes.delete(rappel);
  };
  readonly lireEtat = (): EtatEnvoi => this.etat;

  /** Une photo vient d'être prise : l'envoyer, sans raccourcir une attente après un échec. */
  nouvellePhoto(): void {
    this.publier();
    if (this.minuteur === null) void this.passer();
  }

  /** Essaie tout de suite : ouverture d'un écran de collecte ou retour du réseau. */
  reveiller(): void {
    this.annulerAttente();
    void this.passer();
  }

  /** Bouton « Réessayer » : remet dans la file les photos en échec ou refusées de la campagne. */
  async reessayer(campagne: string): Promise<void> {
    await this.stockage.remettreAEnvoyer(campagne);
    this.publier();
    this.reveiller();
  }

  private annulerAttente(): void {
    if (this.minuteur !== null) clearTimeout(this.minuteur);
    this.minuteur = null;
  }

  private attendre(): void {
    const delai = DELAIS_MS[Math.min(this.echecsDeSuite, DELAIS_MS.length - 1)];
    this.echecsDeSuite += 1;
    this.annulerAttente();
    this.minuteur = setTimeout(() => {
      this.minuteur = null;
      void this.passer();
    }, delai);
  }

  private publier(sessionExpiree = this.etat.sessionExpiree): void {
    this.etat = { version: this.etat.version + 1, sessionExpiree };
    for (const rappel of this.abonnes) rappel();
  }

  /** Vide la file, jusqu'à une panne. Un seul passage à la fois. */
  private async passer(): Promise<void> {
    if (this.enCours) {
      this.encore = true;
      return;
    }
    this.enCours = true;
    try {
      do {
        this.encore = false;
        await this.viderFile();
      } while (this.encore && this.minuteur === null && !this.etat.sessionExpiree);
    } catch {
      // Le stockage du téléphone n'a pas répondu : on réessaiera.
      this.attendre();
    } finally {
      this.enCours = false;
    }
  }

  private async viderFile(): Promise<void> {
    for (let photo = await this.stockage.prochaine(); photo; photo = await this.stockage.prochaine()) {
      try {
        await this.envoyer(photo);
      } catch (e) {
        const statut = e instanceof ErreurApi ? e.statut : 0;
        if (statut === 401) {
          this.publier(true);
          return;
        }
        const refusee = REFUS.includes(statut);
        await this.stockage.marquerEchec(photo.clientId, e instanceof Error ? e.message : 'Erreur inattendue', refusee);
        this.publier(false);
        if (refusee) continue;
        this.attendre();
        return;
      }
      await this.stockage.marquerEnvoyee(photo.clientId);
      this.echecsDeSuite = 0;
      this.publier(false);
    }
  }
}

/** La file de l'application : elle continue quand on change d'écran. */
export const fileEnvoi = new FileEnvoi(stockagePhotos);
if (typeof window !== 'undefined') window.addEventListener('online', () => fileEnvoi.reveiller());
