/** Accidents par l'API, avec la base (US-401, US-402). */
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Accident, Route } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(async () => {
  await demarrerBaseDeTest();
  await Accident.init(); // l'index unique doit exister avant les tests de doublon
}, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };

async function preparer() {
  const app = nouvelleApp();
  const { cookie } = await connecterAvec(app, ['administrateur']);
  const route = await Route.create({ nom: 'RN1 (démo)', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE });
  const id = String(route._id);
  const api = (methode: 'get' | 'post' | 'patch' | 'delete', chemin: string, corps?: object) => {
    const r = request(app)[methode](`/api/v1${chemin}`).set('Cookie', cookie);
    return corps ? r.send(corps) : r;
  };
  return { id, api };
}

const CSV = [
  'date;route;pk;gravite;usager',
  '31/01/2025;RN1 (démo);0,2;deces;pieton',
  '31/01/2025;RN1 (démo);0,2;deces;cycliste',
  '01/02/2025;RN1 (démo);7;deces;pieton',
  '01/02/2025;rn1 (demo);0,5;Blessure grave;Motocycliste',
].join('\n');

describe('saisie à la main', () => {
  it('enregistre, liste, refuse le doublon, puis supprime', async () => {
    const { id, api } = await preparer();
    const corps = { route: id, date: '2025-01-31', pk: '0,2', gravite: 'deces', usager: 'pieton' };
    const cree = await api('post', '/accidents', corps);
    expect(cree.status).toBe(201);
    expect((await api('get', '/accidents')).body).toEqual({ total: 1, accidents: [cree.body] });
    expect(cree.body).toMatchObject({ route: { id, nom: 'RN1 (démo)' }, date: '2025-01-31', pk: 0.2, source: 'saisie' });

    expect((await api('post', '/accidents', { ...corps, usager: 'cycliste' })).body.code).toBe('doublon');
    const refus = await api('post', '/accidents', { ...corps, pk: '7', gravite: '' });
    expect(refus.status).toBe(400);
    expect(Object.keys(refus.body.details)).toEqual(['pk', 'gravite']);

    expect((await api('delete', `/accidents/${cree.body.id}`)).status).toBe(204);
    expect((await api('delete', `/accidents/${cree.body.id}`)).status).toBe(404);
  });
});

describe('import CSV', () => {
  it('le contrôle n’écrit rien et donne les motifs, ligne par ligne', async () => {
    const { api } = await preparer();
    const res = await api('post', '/accidents/import?dryRun=true', { csv: CSV });
    expect(res.body).toEqual({
      total: 4,
      valides: 2,
      erreurs: [
        { ligne: 3, motifs: ['doublon de la ligne 2'] },
        { ligne: 4, motifs: ['PK 7 hors de la route (de 0 à 1)'] },
      ],
      importes: null,
    });
    expect(await Accident.countDocuments()).toBe(0);
  });

  it('importe seulement les lignes valides ; le même fichier une 2e fois n’ajoute rien', async () => {
    const { api } = await preparer();
    expect((await api('post', '/accidents/import', { csv: CSV, fictif: true })).body.importes).toBe(2);
    const { accidents } = (await api('get', '/accidents')).body;
    expect(accidents).toMatchObject([
      { date: '2025-02-01', pk: 0.5, gravite: 'blessure_grave', usager: 'motocycliste', source: 'fictif' },
      { date: '2025-01-31', pk: 0.2, gravite: 'deces', usager: 'pieton', source: 'fictif' },
    ]);
    const encore = (await api('post', '/accidents/import', { csv: CSV })).body;
    expect(encore).toMatchObject({ valides: 0, importes: 0 });
    expect(encore.erreurs[0]).toEqual({ ligne: 2, motifs: ['doublon : cet accident est déjà enregistré'] });
    expect(await Accident.countDocuments()).toBe(2);
  });

  it('400 pour un fichier sans les bons titres', async () => {
    const { api } = await preparer();
    expect((await api('post', '/accidents/import', { csv: 'a;b\n1;2' })).body.code).toBe('csv_illisible');
    expect((await api('post', '/accidents/import', {})).status).toBe(400);
  });
});

describe('une route qui a des accidents', () => {
  it('ne peut pas être supprimée, ni raccourcie en laissant des accidents dehors', async () => {
    const { id, api } = await preparer();
    await api('post', '/accidents', { route: id, date: '2025-01-31', pk: '0,2', gravite: 'deces', usager: 'pieton' });
    expect((await api('delete', `/routes/${id}`)).body.code).toBe('route_avec_accidents');
    expect((await api('patch', `/routes/${id}`, { pkDebut: 1, pkFin: 2 })).body.code).toBe('route_avec_accidents');
    expect((await api('patch', `/routes/${id}`, { nom: 'RN1' })).status).toBe(200);
  });
});
