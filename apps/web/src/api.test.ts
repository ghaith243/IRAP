import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErreurApi, appelApi, definirSurNonConnecte } from './api';

function reponse(statut: number, corps?: unknown): Response {
  return new Response(corps === undefined ? null : JSON.stringify(corps), { status: statut });
}

afterEach(() => {
  vi.unstubAllGlobals();
  definirSurNonConnecte(null);
});

describe('appelApi', () => {
  it('appelle /api/v1 avec le cookie de session et renvoie le JSON', async () => {
    const fetchSimule = vi.fn().mockResolvedValue(reponse(200, { utilisateur: { nom: 'Aïcha' } }));
    vi.stubGlobal('fetch', fetchSimule);

    expect(await appelApi('/auth/me')).toEqual({ utilisateur: { nom: 'Aïcha' } });
    expect(fetchSimule).toHaveBeenCalledWith('/api/v1/auth/me', expect.objectContaining({ method: 'GET', credentials: 'same-origin' }));
  });

  it('envoie le corps en JSON', async () => {
    const fetchSimule = vi.fn().mockResolvedValue(reponse(200, {}));
    vi.stubGlobal('fetch', fetchSimule);
    await appelApi('/auth/login', { methode: 'POST', corps: { email: 'a@b.c', motDePasse: 'x' } });
    const [, options] = fetchSimule.mock.calls[0]!;
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(options.body)).toEqual({ email: 'a@b.c', motDePasse: 'x' });
  });

  it('renvoie undefined sur une réponse 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(204)));
    expect(await appelApi('/auth/logout', { methode: 'POST' })).toBeUndefined();
  });

  it('transforme l’erreur { code, message, details } en ErreurApi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(400, { code: 'requete_invalide', message: 'Requête invalide', details: { email: 'obligatoire' } })));
    const erreur = await appelApi('/auth/login', { methode: 'POST', corps: {} }).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(ErreurApi);
    expect(erreur).toMatchObject({ statut: 400, code: 'requete_invalide', message: 'Requête invalide', details: { email: 'obligatoire' } });
  });

  it('prévient le gestionnaire sur une réponse 401, puis lève l’erreur', async () => {
    const surNonConnecte = vi.fn();
    definirSurNonConnecte(surNonConnecte);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(401, { code: 'non_connecte', message: 'Connexion requise', details: null })));
    await expect(appelApi('/routes')).rejects.toMatchObject({ statut: 401, code: 'non_connecte' });
    expect(surNonConnecte).toHaveBeenCalledTimes(1);
  });

  it('envoie un formulaire tel quel, et peut garder l’écran sur un 401 (envoi en arrière-plan)', async () => {
    const surNonConnecte = vi.fn();
    definirSurNonConnecte(surNonConnecte);
    const fetchSimule = vi.fn().mockResolvedValue(reponse(401, { code: 'non_connecte', message: 'Connexion requise' }));
    vi.stubGlobal('fetch', fetchSimule);
    const corps = new FormData();
    await expect(appelApi('/campaigns/c1/photos', { methode: 'POST', corps, garderEcranSi401: true })).rejects.toMatchObject({ statut: 401 });
    const [, options] = fetchSimule.mock.calls[0]!;
    expect(options.body).toBe(corps);
    expect(options.headers).toBeUndefined(); // le navigateur ajoute lui-même le type et la frontière
    expect(surNonConnecte).not.toHaveBeenCalled();
  });

  it('ne prévient pas le gestionnaire pour les autres erreurs', async () => {
    const surNonConnecte = vi.fn();
    definirSurNonConnecte(surNonConnecte);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { code: 'interdit', message: 'Non', details: null })));
    await expect(appelApi('/routes')).rejects.toMatchObject({ statut: 403 });
    expect(surNonConnecte).not.toHaveBeenCalled();
  });

  it('garde un message lisible si la réponse d’erreur n’est pas du JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 })));
    await expect(appelApi('/routes')).rejects.toMatchObject({ statut: 502, message: 'Erreur 502' });
  });

  it('signale une API injoignable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(appelApi('/health')).rejects.toMatchObject({ statut: 0, code: 'reseau' });
  });
});
