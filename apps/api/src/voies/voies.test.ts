import { longueurTraceKm, type Role } from '@irap/shared';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { longueurKm } from '../geo/pk';
import { Campaign, Route } from '../models';
import { MOT_DE_PASSE, connecterAvec, creerCompte, nouvelleApp, ouvrirSession } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

/** Un tracé droit vers le nord, d'environ `km` kilomètres, avec un point tous les 500 m. */
function trace(km: number, lon = 10.5): { type: 'LineString'; coordinates: [number, number][] } {
  const degParKm = 1 / 111.195;
  const n = Math.max(1, Math.round(km / 0.5));
  return {
    type: 'LineString',
    coordinates: Array.from({ length: n + 1 }, (_, i) => [lon, 33.3 + (km * degParKm * i) / n] as [number, number]),
  };
}

const corps = (extra: Record<string, unknown> = {}) => ({
  nom: 'RN-essai',
  classe: 'RN',
  pkDebut: 0,
  pkFin: 10,
  trace: trace(10),
  ...extra,
});

const tronconUnique = (pkDebut: number, pkFin: number, vitesseLimite = 90) => ({
  pkDebut,
  pkFin,
  vitesseLimite,
  pietonsAttendus: false,
  cyclistesAttendus: false,
});

async function creerRoute(extra: Record<string, unknown> = {}) {
  return Route.create({ nom: 'RN-base', classe: 'RN', pkDebut: 0, pkFin: 10, trace: trace(10), troncons: [], ...extra });
}

async function creerCampagne(routeId: mongoose.Types.ObjectId) {
  const collecteur = await creerCompte(['collecteur']);
  return Campaign.create({ route: routeId, sens: 'aller', date: new Date('2026-11-21'), collecteur: collecteur._id });
}

async function session(roles: Role[]) {
  const app = nouvelleApp();
  const { cookie } = await connecterAvec(app, roles);
  return { app, cookie };
}

describe('GET /routes', () => {
  it('liste nom, classe, PK, longueur du tracé, tronçons, campagnes et démo', async () => {
    const { app, cookie } = await session(['collecteur']);
    const r = await creerRoute({ nom: 'RN-b', demo: true, troncons: [tronconUnique(0, 10)] });
    await creerRoute({ nom: 'RN-a' });
    await creerCampagne(r._id);
    await creerCampagne(r._id);

    const res = await request(app).get('/api/v1/routes').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.map((x: { nom: string }) => x.nom)).toEqual(['RN-a', 'RN-b']);
    expect(res.body[1]).toEqual({
      id: String(r._id),
      nom: 'RN-b',
      classe: 'RN',
      pkDebut: 0,
      pkFin: 10,
      longueurTraceKm: expect.any(Number),
      nbTroncons: 1,
      tronconsComplets: true,
      nbCampagnes: 2,
      demo: true,
    });
    expect(res.body[1].longueurTraceKm).toBeCloseTo(10, 1);
    expect(res.body[0]).toMatchObject({ nbTroncons: 0, tronconsComplets: false, nbCampagnes: 0, demo: false });
    expect(res.body[1]).not.toHaveProperty('trace');
  });

  it('indique des tronçons incomplets quand ils ne couvrent pas la route', async () => {
    const { app, cookie } = await session(['consultant']);
    await creerRoute({ troncons: [tronconUnique(0, 4), tronconUnique(6, 10)] });
    const res = await request(app).get('/api/v1/routes').set('Cookie', cookie);
    expect(res.body[0]).toMatchObject({ nbTroncons: 2, tronconsComplets: false });
  });

  it('ajoute le tracé de chaque route avec ?trace=1', async () => {
    const { app, cookie } = await session(['valideur']);
    await creerRoute();
    const res = await request(app).get('/api/v1/routes?trace=1').set('Cookie', cookie);
    expect(res.body[0].trace.type).toBe('LineString');
    expect(res.body[0].trace.coordinates.length).toBeGreaterThan(2);
  });

  it('est lisible par tous les rôles connectés', async () => {
    await creerRoute();
    for (const role of ['administrateur', 'collecteur', 'valideur', 'consultant'] as Role[]) {
      const { app, cookie } = await session([role]);
      expect((await request(app).get('/api/v1/routes').set('Cookie', cookie)).status, role).toBe(200);
    }
  });
});

describe('GET /routes/:id', () => {
  it('renvoie la route, son tracé et ses tronçons découpés sur le tracé par leurs PK', async () => {
    const { app, cookie } = await session(['collecteur']);
    const r = await creerRoute({ pkDebut: 100, pkFin: 110, troncons: [tronconUnique(100, 104), tronconUnique(104, 110, 50)] });
    const res = await request(app).get(`/api/v1/routes/${r._id}`).set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: String(r._id), nom: 'RN-base', pkDebut: 100, pkFin: 110, tronconsComplets: true, problemesTroncons: [] });
    expect(res.body.trace.coordinates.length).toBeGreaterThan(2);
    expect(res.body.ecartLongueur).toBeLessThan(0.01);
    const [t1, t2] = res.body.troncons;
    expect(t1).toMatchObject({ pkDebut: 100, pkFin: 104, vitesseLimite: 90 });
    expect(t2).toMatchObject({ pkDebut: 104, pkFin: 110, vitesseLimite: 50 });
    expect(longueurKm(t1.geometrie)).toBeCloseTo(4, 1);
    expect(longueurKm(t2.geometrie)).toBeCloseTo(6, 1);
    // Les deux morceaux se touchent au PK 104.
    expect(t1.geometrie.coordinates.at(-1)).toEqual(t2.geometrie.coordinates[0]);
  });

  it('trie les tronçons par PK et donne les problèmes en clair', async () => {
    const { app, cookie } = await session(['collecteur']);
    const r = await creerRoute({ troncons: [tronconUnique(6, 10), tronconUnique(0, 4)] });
    const res = await request(app).get(`/api/v1/routes/${r._id}`).set('Cookie', cookie);
    expect(res.body.troncons.map((t: { pkDebut: number }) => t.pkDebut)).toEqual([0, 6]);
    expect(res.body.problemesTroncons).toEqual(['Trou entre le PK 4 et le PK 6']);
    expect(res.body.tronconsComplets).toBe(false);
  });

  it('met geometrie à null pour un tronçon que le tracé n’atteint pas', async () => {
    const { app, cookie } = await session(['collecteur']);
    const r = await creerRoute({ pkFin: 10, trace: trace(5), troncons: [tronconUnique(0, 4), tronconUnique(4, 10)] });
    const res = await request(app).get(`/api/v1/routes/${r._id}`).set('Cookie', cookie);
    expect(res.body.troncons[0].geometrie).not.toBeNull();
    expect(longueurKm(res.body.troncons[1].geometrie)).toBeCloseTo(1, 1);
    const hors = await creerRoute({ nom: 'RN-court', pkFin: 10, trace: trace(5), troncons: [tronconUnique(0, 5), tronconUnique(8, 10)] });
    const res2 = await request(app).get(`/api/v1/routes/${hors._id}`).set('Cookie', cookie);
    expect(res2.body.troncons[1].geometrie).toBeNull();
  });

  it('404 pour un identifiant invalide ou inconnu', async () => {
    const { app, cookie } = await session(['collecteur']);
    expect((await request(app).get('/api/v1/routes/pas-un-id').set('Cookie', cookie)).status).toBe(404);
    expect((await request(app).get(`/api/v1/routes/${new mongoose.Types.ObjectId()}`).set('Cookie', cookie)).status).toBe(404);
  });
});

describe('POST /routes', () => {
  it('crée la route sans tronçon : 201, avec son détail', async () => {
    const { app, cookie } = await session(['administrateur']);
    const res = await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ nom: '  RN19  ' }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ nom: 'RN19', classe: 'RN', pkDebut: 0, pkFin: 10, nbTroncons: 0, tronconsComplets: false, nbCampagnes: 0, demo: false });
    expect(res.body.problemesTroncons).toHaveLength(1);
    expect(await Route.countDocuments({ nom: 'RN19' })).toBe(1);
  });

  it.each(['RN', 'RR', 'RL'])('accepte la classe %s', async (classe) => {
    const { app, cookie } = await session(['administrateur']);
    expect((await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ classe }))).status).toBe(201);
  });

  it('accepte une Feature et une FeatureCollection d’une seule ligne, comme import-trace', async () => {
    const { app, cookie } = await session(['administrateur']);
    const feature = { type: 'Feature', properties: {}, geometry: trace(10) };
    const collection = { type: 'FeatureCollection', features: [feature] };
    expect((await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ nom: 'A', trace: feature }))).status).toBe(201);
    expect((await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ nom: 'B', trace: collection }))).status).toBe(201);
  });

  it('refuse un tracé qui n’est pas une seule ligne : 400', async () => {
    const { app, cookie } = await session(['administrateur']);
    const feature = { type: 'Feature', geometry: trace(10) };
    for (const t of [
      { type: 'FeatureCollection', features: [feature, feature] },
      { type: 'Point', coordinates: [10, 33] },
      { type: 'LineString', coordinates: [[10, 33]] },
      { type: 'LineString', coordinates: [[10, 33], [10, 95]] },
      'pas du GeoJSON',
      null,
    ]) {
      const res = await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ trace: t }));
      expect(res.status).toBe(400);
      expect(res.body.details).toHaveProperty('trace');
    }
  });

  it('refuse un nom déjà pris : 409', async () => {
    const { app, cookie } = await session(['administrateur']);
    await creerRoute({ nom: 'RN19' });
    const res = await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ nom: 'RN19' }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('nom_deja_utilise');
    expect(await Route.countDocuments()).toBe(1);
  });

  it('deux créations simultanées du même nom : une seule réussit', async () => {
    const { app, cookie } = await session(['administrateur']);
    await Route.init();
    const envois = await Promise.all([1, 2, 3].map(() => request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps())));
    expect(envois.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it.each([
    ['un nom vide', { nom: ' ' }, 'nom'],
    ['une classe inconnue', { classe: 'RX' }, 'classe'],
    ['un PK de début négatif', { pkDebut: -1 }, 'pkDebut'],
    ['un PK de fin égal au PK de début', { pkDebut: 5, pkFin: 5 }, 'pkFin'],
    ['un PK de fin inférieur au PK de début', { pkDebut: 12, pkFin: 10 }, 'pkFin'],
    ['un PK qui n’est pas un nombre', { pkFin: '10' }, 'pkFin'],
    ['un champ inconnu', { demo: true }, 'demo'],
  ])('400 avec %s', async (_, extra, champ) => {
    const { app, cookie } = await session(['administrateur']);
    const res = await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps(extra));
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty(champ);
  });

  it('refuse un tracé dont la longueur s’écarte de plus de 2 % des PK : 400 avec les deux longueurs', async () => {
    const { app, cookie } = await session(['administrateur']);
    const res = await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ pkFin: 12 }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('longueur_incoherente');
    expect(res.body.details.longueurTraceKm).toBeCloseTo(10, 1);
    expect(res.body.details.longueurAttendueKm).toBe(12);
    expect(res.body.details.ecart).toBeGreaterThan(0.02);
    expect(await Route.countDocuments()).toBe(0);
  });

  it('accepte un écart de 1,5 % et refuse 2,5 %', async () => {
    const { app, cookie } = await session(['administrateur']);
    const longueur = longueurTraceKm(trace(10).coordinates);
    const envoyer = (pkFin: number, nom: string) => request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ nom, pkFin }));
    expect((await envoyer(longueur / 1.015, 'proche')).status).toBe(201);
    expect((await envoyer(longueur / 1.025, 'loin')).status).toBe(400);
  });

  it('compte l’étendue des PK, pas le PK de fin seul', async () => {
    const { app, cookie } = await session(['administrateur']);
    const res = await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ pkDebut: 452.1, pkFin: 462.1 }));
    expect(res.status).toBe(201);
  });
});

describe('PATCH /routes/:id', () => {
  it('modifie le nom et la classe', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    const res = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ nom: 'RN-neuve', classe: 'RR' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nom: 'RN-neuve', classe: 'RR' });
  });

  it('refuse un nom pris par une autre route : 409', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    await creerRoute({ nom: 'RN-autre' });
    expect((await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ nom: 'RN-autre' })).status).toBe(409);
    expect((await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ nom: 'RN-base' })).status).toBe(200);
  });

  it('modifie le tracé et les PK tant qu’aucune campagne n’existe, avec le contrôle de longueur', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    const ok = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ pkFin: 5, trace: trace(5) });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ pkFin: 5 });
    expect(ok.body.longueurTraceKm).toBeCloseTo(5, 1);

    const trop = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ pkFin: 9 });
    expect(trop.status).toBe(400);
    expect(trop.body.code).toBe('longueur_incoherente');
    expect((await Route.findById(r._id).lean())?.pkFin).toBe(5);

    const inverse = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ pkDebut: 7 });
    expect(inverse.status).toBe(400);
    expect(inverse.body.details).toHaveProperty('pkFin');
  });

  it('refuse le tracé et les PK (409) dès qu’une campagne existe, mais permet le nom et la classe', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    await creerCampagne(r._id);
    for (const corpsInterdit of [{ trace: trace(10) }, { pkDebut: 0 }, { pkFin: 10 }, { nom: 'X', pkFin: 10 }]) {
      const res = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send(corpsInterdit);
      expect(res.status, JSON.stringify(Object.keys(corpsInterdit))).toBe(409);
      expect(res.body.code).toBe('route_avec_campagnes');
    }
    expect((await Route.findById(r._id).lean())?.nom).toBe('RN-base');
    const permis = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ nom: 'RN-renommee', classe: 'RL' });
    expect(permis.status).toBe(200);
    expect(permis.body.nbCampagnes).toBe(1);
  });

  it('400 sans champ, avec un champ inconnu (troncons passe par PUT) ; 404 pour une route inconnue', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    expect((await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({})).status).toBe(400);
    expect((await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ troncons: [] })).status).toBe(400);
    expect((await request(app).patch(`/api/v1/routes/${new mongoose.Types.ObjectId()}`).set('Cookie', cookie).send({ nom: 'x' })).status).toBe(404);
  });
});

describe('DELETE /routes/:id', () => {
  it('supprime la route avec ses tronçons : 204', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute({ troncons: [tronconUnique(0, 10)] });
    expect((await request(app).delete(`/api/v1/routes/${r._id}`).set('Cookie', cookie)).status).toBe(204);
    expect(await Route.countDocuments()).toBe(0);
    expect((await request(app).get(`/api/v1/routes/${r._id}`).set('Cookie', cookie)).status).toBe(404);
  });

  it('refuse s’il existe une campagne : 409, la route reste', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    await creerCampagne(r._id);
    const res = await request(app).delete(`/api/v1/routes/${r._id}`).set('Cookie', cookie);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('route_avec_campagnes');
    expect(await Route.countDocuments()).toBe(1);
  });

  it('404 pour une route inconnue', async () => {
    const { app, cookie } = await session(['administrateur']);
    expect((await request(app).delete(`/api/v1/routes/${new mongoose.Types.ObjectId()}`).set('Cookie', cookie)).status).toBe(404);
    expect((await request(app).delete('/api/v1/routes/xyz').set('Cookie', cookie)).status).toBe(404);
  });
});

describe('PUT /routes/:id/troncons', () => {
  const putBrut = (app: ReturnType<typeof nouvelleApp>, cookie: string, id: unknown, corps: unknown) =>
    request(app).put(`/api/v1/routes/${id}/troncons`).set('Cookie', cookie).send(corps as object);
  // Seul format accepté : { troncons: [...] }.
  const put = (app: ReturnType<typeof nouvelleApp>, cookie: string, id: unknown, troncons: unknown) =>
    putBrut(app, cookie, id, { troncons });

  it('remplace toute la liste, triée par PK, et renvoie la route avec les géométries', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute({ troncons: [tronconUnique(0, 10, 30)] });
    const res = await put(app, cookie, r._id, [
      { pkDebut: 5, pkFin: 10, vitesseLimite: 90 },
      { pkDebut: 0, pkFin: 5, vitesseLimite: 50, pietonsAttendus: true, cyclistesAttendus: true },
    ]);
    expect(res.status).toBe(200);
    expect(res.body.troncons.map((t: { pkDebut: number; vitesseLimite: number }) => [t.pkDebut, t.vitesseLimite])).toEqual([[0, 50], [5, 90]]);
    expect(res.body.troncons[0]).toMatchObject({ pietonsAttendus: true, cyclistesAttendus: true });
    expect(res.body.troncons[1]).toMatchObject({ pietonsAttendus: false, cyclistesAttendus: false });
    expect(res.body.troncons[0].geometrie).not.toBeNull();
    expect(res.body.tronconsComplets).toBe(true);
    expect(res.body).not.toHaveProperty('avertissement');
    expect((await Route.findById(r._id).lean())?.troncons).toHaveLength(2);
  });

  it('n’accepte que { troncons: [...] } : une liste nue est refusée (400) et ne change rien', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute({ troncons: [tronconUnique(0, 10, 70)] });
    const res = await putBrut(app, cookie, r._id, [tronconUnique(0, 10, 30)]);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('requete_invalide');
    expect(res.body.details.troncons).toBeDefined();
    const apres = await request(app).get(`/api/v1/routes/${r._id}`).set('Cookie', cookie);
    expect(apres.body.troncons[0].vitesseLimite).toBe(70);
  });

  it('arrondit les PK au mètre', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    const res = await put(app, cookie, r._id, [tronconUnique(0.0001, 4.0004), tronconUnique(4.0004, 9.9996)]);
    expect(res.status).toBe(200);
    expect(res.body.troncons.map((t: { pkDebut: number; pkFin: number }) => [t.pkDebut, t.pkFin])).toEqual([[0, 4], [4, 10]]);
  });

  it.each([
    ['un trou', [tronconUnique(0, 4), tronconUnique(5, 10)], 'Trou entre le PK 4 et le PK 5'],
    ['un chevauchement', [tronconUnique(0, 6), tronconUnique(5, 10)], 'Chevauchement entre le PK 5 et le PK 6'],
    ['un début manquant', [tronconUnique(1, 10)], 'Le premier tronçon commence au PK 1'],
    ['une fin manquante', [tronconUnique(0, 9)], 'Le dernier tronçon finit au PK 9'],
    ['une vitesse trop basse', [tronconUnique(0, 10, 5)], 'vitesse limite'],
    ['une vitesse trop haute', [tronconUnique(0, 10, 140)], 'vitesse limite'],
    ['un PK de fin égal au PK de début', [tronconUnique(0, 5), tronconUnique(5, 5), tronconUnique(5, 10)], 'le PK de fin doit être supérieur'],
    ['une liste vide', [], 'Aucun tronçon'],
  ])('refuse %s : 400 avec les problèmes dans details, et ne change rien', async (_, troncons, extrait) => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute({ troncons: [tronconUnique(0, 10, 70)] });
    const res = await put(app, cookie, r._id, troncons);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('troncons_invalides');
    expect(res.body.details.problemes.join(' | ')).toContain(extrait);
    const enBase = await Route.findById(r._id).lean();
    expect(enBase?.troncons.map((t) => t.vitesseLimite)).toEqual([70]);
  });

  it('liste tous les problèmes à la fois', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    const res = await put(app, cookie, r._id, [tronconUnique(1, 3), tronconUnique(2, 4), tronconUnique(6, 9)]);
    expect(res.body.details.problemes).toHaveLength(4);
  });

  it('refuse un corps mal formé : 400', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    for (const mauvais of ['texte', { troncons: 'x' }, {}, [tronconUnique(0, 10)]]) {
      const res = await putBrut(app, cookie, r._id, mauvais);
      expect(res.status, JSON.stringify(mauvais)).toBe(400);
    }
    for (const mauvais of [
      [{ pkDebut: 0, pkFin: 10 }],
      [{ pkDebut: '0', pkFin: 10, vitesseLimite: 90 }],
      [{ ...tronconUnique(0, 10), pietonsAttendus: 'oui' }],
      [{ ...tronconUnique(0, 10), route: 'x' }],
      [null],
    ]) {
      const res = await put(app, cookie, r._id, mauvais);
      expect(res.status, JSON.stringify(mauvais)).toBe(400);
    }
  });

  it('reste permis quand des campagnes existent, avec l’avertissement sur les étoiles', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    await creerCampagne(r._id);
    const res = await put(app, cookie, r._id, [tronconUnique(0, 10, 70)]);
    expect(res.status).toBe(200);
    expect(res.body.avertissement).toBe('Les étoiles déjà calculées devront être recalculées.');
    expect(res.body.troncons[0].vitesseLimite).toBe(70);
  });

  it('404 pour une route inconnue', async () => {
    const { app, cookie } = await session(['administrateur']);
    expect((await put(app, cookie, new mongoose.Types.ObjectId(), [tronconUnique(0, 10)])).status).toBe(404);
  });
});

describe('écriture réservée à l’administrateur, lecture pour tous', () => {
  it.each(['collecteur', 'valideur', 'consultant'] as Role[])('403 en écriture pour %s, et rien ne change', async (role) => {
    const { app, cookie } = await session([role]);
    const r = await creerRoute({ troncons: [tronconUnique(0, 10)] });
    const id = String(r._id);
    expect((await request(app).get(`/api/v1/routes/${id}`).set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps({ nom: 'Autre' }))).status).toBe(403);
    expect((await request(app).patch(`/api/v1/routes/${id}`).set('Cookie', cookie).send({ nom: 'Pirate' })).status).toBe(403);
    expect((await request(app).put(`/api/v1/routes/${id}/troncons`).set('Cookie', cookie).send({ troncons: [tronconUnique(0, 10, 30)] })).status).toBe(403);
    expect((await request(app).delete(`/api/v1/routes/${id}`).set('Cookie', cookie)).status).toBe(403);
    const enBase = await Route.find().lean();
    expect(enBase).toHaveLength(1);
    expect(enBase[0]).toMatchObject({ nom: 'RN-base' });
    expect(enBase[0]!.troncons[0]!.vitesseLimite).toBe(90);
  });

  it('un administrateur qui a aussi le rôle collecteur garde ses droits d’écriture', async () => {
    const app = nouvelleApp();
    const compte = await creerCompte(['administrateur', 'collecteur']);
    const cookie = await ouvrirSession(app, compte.email, MOT_DE_PASSE);
    expect((await request(app).post('/api/v1/routes').set('Cookie', cookie).send(corps())).status).toBe(201);
  });
});

describe('Taille des corps JSON', () => {
  const MO = 1024 * 1024;
  /** Corps JSON d'environ `octets` octets (un champ de remplissage inconnu : refusé par la validation, mais lu en entier). */
  const gros = (octets: number) => ({ remplissage: 'x'.repeat(octets) });

  it('POST /routes : 1,5 Mo est lu (400 de validation, pas 413) ; au-delà de 2 Mo : 413', async () => {
    const { app, cookie } = await session(['administrateur']);
    const ok = await request(app).post('/api/v1/routes').set('Cookie', cookie).send({ ...corps(), ...gros(1.5 * MO) });
    expect(ok.status).toBe(400);
    const trop = await request(app).post('/api/v1/routes').set('Cookie', cookie).send({ ...corps(), ...gros(2.1 * MO) });
    expect(trop.status).toBe(413);
    expect(trop.body.code).toBe('requete_trop_grande');
  });

  it('PATCH /routes/:id : 1,5 Mo est lu ; au-delà de 2 Mo : 413', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    const ok = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ nom: 'RN-x', ...gros(1.5 * MO) });
    expect(ok.status).toBe(400);
    const trop = await request(app).patch(`/api/v1/routes/${r._id}`).set('Cookie', cookie).send({ nom: 'RN-x', ...gros(2.1 * MO) });
    expect(trop.status).toBe(413);
  });

  it('le reste de l’API reste limité à 1 Mo : PUT /routes/:id/troncons, POST /users, POST /auth/connexion', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await creerRoute();
    expect((await request(app).put(`/api/v1/routes/${r._id}/troncons`).set('Cookie', cookie).send({ troncons: [], ...gros(1.2 * MO) })).status).toBe(413);
    expect((await request(app).post('/api/v1/users').set('Cookie', cookie).send(gros(1.2 * MO))).status).toBe(413);
    expect((await request(app).post('/api/v1/auth/connexion').send(gros(1.2 * MO))).status).toBe(413);
    // Juste sous la limite : lu, puis refusé par la validation.
    expect((await request(app).put(`/api/v1/routes/${r._id}/troncons`).set('Cookie', cookie).send({ troncons: [], ...gros(0.9 * MO) })).status).toBe(400);
  });
});
