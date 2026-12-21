/** TMJA par l'API, avec la base (US-403). */
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Route, Trafic } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };
const DEMI_TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.3044965]] };

async function preparer() {
  const app = nouvelleApp();
  const { cookie } = await connecterAvec(app, ['administrateur']);
  const route = await Route.create({ nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE });
  const id = String(route._id);
  const api = (methode: 'get' | 'post' | 'patch' | 'delete', chemin: string, corps?: object) => {
    const r = request(app)[methode](`/api/v1${chemin}`).set('Cookie', cookie);
    return corps ? r.send(corps) : r;
  };
  return { id, api };
}

describe('POST, GET et DELETE /traffic', () => {
  it('enregistre plusieurs années pour la route et une portion, les liste de la plus récente à la plus ancienne, puis supprime', async () => {
    const { id, api } = await preparer();
    const r1 = await api('post', '/traffic', { route: id, tmja: '6 000', annee: 2019 });
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject({ route: { id, nom: 'RN1' }, tmja: 6000, annee: 2019, pkDebut: null, pkFin: null, source: 'saisie' });
    expect((await api('post', '/traffic', { route: id, tmja: 6500, annee: 2021 })).status).toBe(201);
    expect((await api('post', '/traffic', { route: id, tmja: 9000, annee: 2021, pkDebut: '0,2', pkFin: '0,6' })).status).toBe(201);

    const liste = (await api('get', `/traffic?route=${id}`)).body as { annee: number; pkDebut: number | null; tmja: number }[];
    expect(liste.map(({ annee, pkDebut, tmja }) => ({ annee, pkDebut, tmja }))).toEqual([
      { annee: 2021, pkDebut: null, tmja: 6500 },
      { annee: 2021, pkDebut: 0.2, tmja: 9000 },
      { annee: 2019, pkDebut: null, tmja: 6000 },
    ]);

    expect((await api('delete', `/traffic/${r1.body.id}`)).status).toBe(204);
    expect((await api('delete', `/traffic/${r1.body.id}`)).status).toBe(404);
    expect(await Trafic.countDocuments()).toBe(2);
  });

  it('refuse un TMJA nul, une année absente, une portion hors route, une route inconnue, et un doublon (409)', async () => {
    const { id, api } = await preparer();
    expect((await api('post', '/traffic', { route: id, tmja: 0, annee: 2020 })).body.details).toHaveProperty('tmja');
    expect((await api('post', '/traffic', { route: id, tmja: 5000 })).body.details).toHaveProperty('annee');
    expect((await api('post', '/traffic', { route: id, tmja: 5000, annee: 2020, pkDebut: 0.5, pkFin: 3 })).body.details).toHaveProperty('pkFin');
    expect((await api('post', '/traffic', { route: '6b2450699200000000000000', tmja: 5000, annee: 2020 })).body.details).toHaveProperty('route');
    expect((await api('post', '/traffic', { route: id, tmja: 5000, annee: 2020 })).status).toBe(201);
    expect((await api('post', '/traffic', { route: id, tmja: 5200, annee: 2020 })).status).toBe(409);
    expect(await Trafic.countDocuments()).toBe(1);
  });
});

describe('effet sur la route', () => {
  it('raccourcir la route est refusé si une portion de TMJA en sortirait ; la supprimer emporte ses mesures', async () => {
    const { id, api } = await preparer();
    await api('post', '/traffic', { route: id, tmja: 9000, annee: 2021, pkDebut: 0.6, pkFin: 0.9 });
    const raccourcie = await api('patch', `/routes/${id}`, { pkFin: 0.5, trace: DEMI_TRACE });
    expect(raccourcie.status).toBe(409);
    expect(raccourcie.body.code).toBe('route_avec_trafic');

    expect((await api('delete', `/routes/${id}`)).status).toBe(204);
    expect(await Trafic.countDocuments()).toBe(0);
  });
});
