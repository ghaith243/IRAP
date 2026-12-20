/** Paramètres du calcul par l'API, avec la base (US-306). */
import { CLES_PARAMETRES, PARAMETRES_DEFAUT, type ParametreLu } from '@irap/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lireSeuilConfiance } from '../campagnes/reglages';
import { Parametre } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

async function preparer() {
  const app = nouvelleApp();
  const { cookie } = await connecterAvec(app, ['administrateur'], { nom: 'Ada' });
  const lire = async () => (await request(app).get('/api/v1/parameters').set('Cookie', cookie)).body as ParametreLu[];
  const changer = (cle: string, valeur: unknown) => request(app).patch(`/api/v1/parameters/${cle}`).set('Cookie', cookie).send({ valeur });
  return { lire, changer };
}

describe('GET /parameters', () => {
  it('donne tous les paramètres du cahier des charges, même sur une base vide', async () => {
    const { lire } = await preparer();
    const lus = await lire();
    expect(lus.map((p) => p.cle)).toEqual(CLES_PARAMETRES);
    for (const p of lus) expect(p, p.cle).toEqual({ cle: p.cle, valeur: PARAMETRES_DEFAUT[p.cle], defaut: PARAMETRES_DEFAUT[p.cle], historique: [] });
  });

  it('ne touche pas à une valeur déjà modifiée', async () => {
    await Parametre.create({ cle: 'cf.gravite.occupants', valeur: 9 });
    const { lire } = await preparer();
    expect((await lire()).find((p) => p.cle === 'cf.gravite.occupants')!.valeur).toBe(9);
  });
});

describe('PATCH /parameters/:key', () => {
  it('garde l’historique : ancienne valeur, nouvelle valeur, auteur et date, le plus récent d’abord', async () => {
    const { changer } = await preparer();
    await changer('bandes.occupants', [2, 5, 12.5, 22.5]);
    const res = await changer('bandes.occupants', [3, 5, 12.5, 22.5]);
    expect(res.status).toBe(200);
    expect(res.body.valeur).toEqual([3, 5, 12.5, 22.5]);
    expect(res.body.historique).toEqual([
      { ancienneValeur: [2, 5, 12.5, 22.5], nouvelleValeur: [3, 5, 12.5, 22.5], auteur: 'Ada', le: expect.any(String) },
      { ancienneValeur: [2.5, 5, 12.5, 22.5], nouvelleValeur: [2, 5, 12.5, 22.5], auteur: 'Ada', le: expect.any(String) },
    ]);
  });

  it('la même valeur ne laisse pas de trace, même avec les champs dans un autre ordre', async () => {
    const { changer } = await preparer();
    const res = await changer('sr.probabilite', { absent: 1.8, etroit: 1.4, large: 1 });
    expect(res.status).toBe(200);
    expect(res.body.historique).toEqual([]);
  });

  it('le reste de la plateforme lit tout de suite la nouvelle valeur', async () => {
    const { changer } = await preparer();
    await changer('ia.seuil_confiance', 0.65);
    expect(await lireSeuilConfiance()).toBe(0.65);
  });

  it('400 pour une valeur impossible, 404 pour un paramètre inconnu : rien ne change', async () => {
    const { lire, changer } = await preparer();
    const refus = await changer('bandes.pietons', [1, 0.2, 7.5, 15]);
    expect(refus.status).toBe(400);
    expect(refus.body.details.valeur).toContain('de plus en plus grandes');
    expect((await changer('inconnu', 1)).status).toBe(404);
    expect((await lire()).every((p) => p.historique.length === 0)).toBe(true);
  });
});
