import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi } from '../api';
import { DELAIS_MS, FileEnvoi, envoyerPhoto } from './envoi';
import type { PhotoStockee, StatutPhoto } from './stockage';

/** Stockage en mémoire, avec le même ordre que le vrai : jamais essayées d'abord, puis échecs. */
class FauxStockage {
  photos = new Map<string, { statut: StatutPhoto; tentatives: number; erreur: string | null }>();
  ajouter(...ids: string[]) {
    for (const id of ids) this.photos.set(id, { statut: 'a_envoyer', tentatives: 0, erreur: null });
  }
  async prochaine() {
    for (const statut of ['a_envoyer', 'echec']) {
      const id = [...this.photos].filter(([, p]) => p.statut === statut).sort((a, b) => a[1].tentatives - b[1].tentatives)[0]?.[0];
      if (id) return { clientId: id } as PhotoStockee;
    }
    return null;
  }
  async marquerEnvoyee(id: string) {
    this.photos.get(id)!.statut = 'envoyee';
  }
  async marquerEchec(id: string, erreur: string, refusee: boolean) {
    const p = this.photos.get(id)!;
    Object.assign(p, { statut: refusee ? 'refusee' : 'echec', erreur, tentatives: p.tentatives + 1 });
  }
  async remettreAEnvoyer() {
    for (const p of this.photos.values()) if (p.statut !== 'envoyee') p.statut = 'a_envoyer';
  }
  statuts() {
    return [...this.photos.values()].map((p) => p.statut);
  }
}

const panne = () => new ErreurApi(0, 'reseau', 'Réseau coupé');
let stockage: FauxStockage;
beforeEach(() => {
  vi.useFakeTimers();
  stockage = new FauxStockage();
});
afterEach(() => vi.useRealTimers());
const laisserFaire = () => vi.advanceTimersByTimeAsync(0);

describe('FileEnvoi', () => {
  it('envoie toutes les photos, une par une, dans l’ordre', async () => {
    stockage.ajouter('a', 'b', 'c');
    let simultanes = 0;
    let max = 0;
    const envoyees: string[] = [];
    const file = new FileEnvoi(stockage, async (p) => {
      max = Math.max(max, ++simultanes);
      await Promise.resolve();
      envoyees.push(p.clientId);
      simultanes -= 1;
    });
    file.reveiller();
    file.reveiller();
    await laisserFaire();
    expect(envoyees).toEqual(['a', 'b', 'c']);
    expect(max).toBe(1);
    expect(stockage.statuts()).toEqual(['envoyee', 'envoyee', 'envoyee']);
  });

  it('réessaie seule après une panne, de plus en plus tard, puis repart au premier succès', async () => {
    stockage.ajouter('a');
    const envoyer = vi.fn().mockRejectedValueOnce(panne()).mockRejectedValueOnce(panne()).mockResolvedValue(undefined);
    const file = new FileEnvoi(stockage, envoyer);
    file.reveiller();
    await laisserFaire();
    expect(stockage.photos.get('a')).toMatchObject({ statut: 'echec', erreur: 'Réseau coupé' });
    await vi.advanceTimersByTimeAsync(DELAIS_MS[0]);
    expect(envoyer).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(DELAIS_MS[0]);
    expect(envoyer).toHaveBeenCalledTimes(2); // la deuxième attente est plus longue
    await vi.advanceTimersByTimeAsync(DELAIS_MS[1]);
    expect(stockage.statuts()).toEqual(['envoyee']);
  });

  it('une nouvelle photo ne raccourcit pas l’attente après une panne, mais « Réessayer » repart tout de suite', async () => {
    stockage.ajouter('a');
    const envoyer = vi.fn().mockRejectedValueOnce(panne()).mockResolvedValue(undefined);
    const file = new FileEnvoi(stockage, envoyer);
    file.reveiller();
    await laisserFaire();
    stockage.ajouter('b');
    file.nouvellePhoto();
    await laisserFaire();
    expect(envoyer).toHaveBeenCalledTimes(1);
    await file.reessayer('c1');
    await laisserFaire();
    expect(stockage.statuts()).toEqual(['envoyee', 'envoyee']);
  });

  it('passe à la photo suivante quand le serveur en refuse une, et ne la renvoie pas seule', async () => {
    stockage.ajouter('a', 'b');
    const envoyer = vi.fn().mockRejectedValueOnce(new ErreurApi(409, 'campagne_fermee', 'Fermée')).mockResolvedValue(undefined);
    const file = new FileEnvoi(stockage, envoyer);
    file.reveiller();
    await laisserFaire();
    expect(stockage.statuts()).toEqual(['refusee', 'envoyee']);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(envoyer).toHaveBeenCalledTimes(2);
    await file.reessayer('c1');
    await laisserFaire();
    expect(stockage.statuts()).toEqual(['envoyee', 'envoyee']);
  });

  it('session expirée : s’arrête sans marquer d’échec, et reprend après la reconnexion', async () => {
    stockage.ajouter('a', 'b');
    const envoyer = vi.fn().mockRejectedValueOnce(new ErreurApi(401, 'non_connecte', 'Connexion requise')).mockResolvedValue(undefined);
    const file = new FileEnvoi(stockage, envoyer);
    file.reveiller();
    await laisserFaire();
    expect(file.lireEtat().sessionExpiree).toBe(true);
    expect(stockage.statuts()).toEqual(['a_envoyer', 'a_envoyer']);
    file.reveiller();
    await laisserFaire();
    expect(file.lireEtat().sessionExpiree).toBe(false);
    expect(stockage.statuts()).toEqual(['envoyee', 'envoyee']);
  });

  it('prévient les écrans à chaque photo traitée', async () => {
    stockage.ajouter('a', 'b');
    const file = new FileEnvoi(stockage, async () => undefined);
    const rappel = vi.fn();
    const desabonner = file.abonner(rappel);
    file.reveiller();
    await laisserFaire();
    expect(rappel).toHaveBeenCalledTimes(2);
    desabonner();
    file.nouvellePhoto();
    expect(rappel).toHaveBeenCalledTimes(2);
  });
});

describe('envoyerPhoto', () => {
  const photo = {
    clientId: 'x',
    campagne: 'c1',
    metadonnees: { clientId: 'x', campagne: 'c1' },
    image: new Blob(['grande']),
    miniature: new Blob(['petite']),
  } as unknown as PhotoStockee;
  afterEach(() => vi.unstubAllGlobals());

  it('envoie l’image, la miniature et les métadonnées, et exige l’accusé de cette photo', async () => {
    const fetchSimule = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ photoId: 'p', clientId: 'x', segment: null }), { status: 201 }));
    vi.stubGlobal('fetch', fetchSimule);
    await envoyerPhoto(photo);
    const [url, options] = fetchSimule.mock.calls[0]!;
    expect(url).toBe('/api/v1/campaigns/c1/photos');
    const corps = options.body as FormData;
    expect(JSON.parse(corps.get('metadonnees') as string)).toEqual(photo.metadonnees);
    expect(await (corps.get('image') as Blob).text()).toBe('grande');
    expect(await (corps.get('miniature') as Blob).text()).toBe('petite');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200 })));
    await expect(envoyerPhoto(photo)).rejects.toThrow(/Accusé/);
  });
});
