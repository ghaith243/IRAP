/** GET /routes/:id/sections avec la base (US-404, US-405). */
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Accident, Route } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

// Environ 2,5 km vers le nord : la longueur du tracé correspond aux PK.
const TRACE = {
  type: 'LineString' as const,
  coordinates: [
    [10.5, 33.3],
    [10.5, 33.3224825],
  ],
};

async function preparer() {
  const app = nouvelleApp();
  const { cookie } = await connecterAvec(app, ['administrateur']);
  const route = await Route.create({ nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 2.5, trace: TRACE });
  const accident = (pk: number, gravite: 'deces' | 'blessure_grave' | 'blessure_legere', date: string) =>
    Accident.create({ route: route._id, pk, date: new Date(`${date}T00:00:00Z`), gravite, usager: 'vehicule' });
  await accident(0.4, 'deces', '2018-01-01');
  await accident(1, 'blessure_grave', '2020-05-01');
  await accident(2.5, 'blessure_legere', '2021-12-31');
  const appeler = (requete = '') => request(app).get(`/api/v1/routes/${String(route._id)}/sections${requete}`).set('Cookie', cookie);
  const lire = async (requete = '') => (await appeler(requete)).body;
  const changerLongueur = (valeur: number) => request(app).patch('/api/v1/parameters/risque.longueur_section_km').set('Cookie', cookie).send({ valeur });
  return { appeler, lire, changerLongueur };
}

describe('GET /routes/:id/sections', () => {
  it('sections de 1 km, la dernière plus courte, avec les accidents rattachés par leur PK', async () => {
    const { lire } = await preparer();
    const r = await lire();
    expect(r.longueurKm).toBe(1);
    expect(r.horsRoute).toBe(0);
    expect(
      r.sections.map((s: { pkDebut: number; pkFin: number; longueurKm: number; accidents: { total: number } }) => [
        s.pkDebut,
        s.pkFin,
        s.longueurKm,
        s.accidents.total,
      ]),
    ).toEqual([
      [0, 1, 1, 1],
      [1, 2, 1, 1],
      [2, 2.5, 0.5, 1],
    ]);
    expect(r.sections[0].accidents).toEqual({ total: 1, fsi: 1, fi: 1, deces: 1, blessure_grave: 0, blessure_legere: 0 });
  });

  it('une nouvelle longueur redécoupe et rattache tout de suite', async () => {
    const { lire, changerLongueur } = await preparer();
    expect((await changerLongueur(0.5)).status).toBe(200);
    const r = await lire();
    expect(r.longueurKm).toBe(0.5);
    expect(r.sections.map((s: { accidents: { total: number } }) => s.accidents.total)).toEqual([1, 0, 1, 0, 1]);
    expect((await changerLongueur(0.01)).status).toBe(400);
  });
});

describe('période d’analyse (US-405)', () => {
  it('sans période : de la première à la dernière année d’accident, sans avertissement', async () => {
    const { lire } = await preparer();
    const r = await lire();
    expect(r.periode).toEqual({ debut: 2018, fin: 2021, nbAnnees: 4 });
    expect(r.anneesAccidents).toEqual({ min: 2018, max: 2021 });
    expect(r.avertissement).toBeNull();
    expect(r.sections[0].accidents).toMatchObject({ total: 1, fsi: 1, fi: 1 });
  });

  it('ne compte que les accidents de la période ; F&SI = décès + blessés graves, FI = décès ; avertit sous 3 ans', async () => {
    const { lire } = await preparer();
    const r = await lire('?debut=2020&fin=2021');
    expect(r.periode).toEqual({ debut: 2020, fin: 2021, nbAnnees: 2 });
    expect(r.sections.map((s: { accidents: { total: number; fsi: number; fi: number } }) => [s.accidents.total, s.accidents.fsi, s.accidents.fi])).toEqual([
      [0, 0, 0],
      [1, 1, 0],
      [1, 0, 0],
    ]);
    expect(r.avertissement).toContain('2 ans');
    expect((await lire('?debut=2017&fin=2019')).avertissement).toBeNull();
  });

  it('400 pour une période à l’envers ou incomplète', async () => {
    const { appeler } = await preparer();
    expect((await appeler('?debut=2021&fin=2017')).body.details).toHaveProperty('fin');
    expect((await appeler('?debut=2019')).status).toBe(400);
  });
});
