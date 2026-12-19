import { CODES_ATTRIBUTS, ATTRIBUTS } from '@irap/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceIAInjoignable, clientIA } from './client';
import { PredictionInvalide } from './prediction';

const bonne = { modelVersion: 'v1', attributes: Object.fromEntries(CODES_ATTRIBUTS.map((c) => [c, { value: ATTRIBUTS[c].valeurs[0], confidence: 0.9 }])) };
const repond = (statut: number, corps: unknown) => vi.fn(async () => new Response(JSON.stringify(corps), { status: statut }));
const analyser = clientIA('http://ia');
afterEach(() => vi.unstubAllGlobals());

describe('clientIA', () => {
  it('envoie l’image en JPEG à /predict et lit la réponse', async () => {
    const appel = repond(200, bonne);
    vi.stubGlobal('fetch', appel);
    expect((await analyser(Buffer.from('abc'))).propositions).toHaveLength(8);
    const [url, options] = appel.mock.calls[0] as unknown as [string, { body: FormData }];
    expect(url).toBe('http://ia/predict');
    const image = options.body.get('image') as File;
    expect(image.type).toBe('image/jpeg');
    expect(await image.text()).toBe('abc');
  });

  it('distingue un service injoignable, une panne du service et une photo refusée', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(analyser(Buffer.from('a'))).rejects.toBeInstanceOf(ServiceIAInjoignable);
    vi.stubGlobal('fetch', repond(500, {}));
    const panne = await analyser(Buffer.from('a')).catch((e: unknown) => e);
    expect(panne).not.toBeInstanceOf(PredictionInvalide);
    expect(panne).not.toBeInstanceOf(ServiceIAInjoignable);
    for (const reponse of [repond(415, {}), repond(200, { modelVersion: 'v1' })]) {
      vi.stubGlobal('fetch', reponse);
      await expect(analyser(Buffer.from('a'))).rejects.toBeInstanceOf(PredictionInvalide);
    }
  });
});
