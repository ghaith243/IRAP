/** Saisie à la main d'un segment, avec la base (US-209, US-207). */
import { ATTRIBUTS, CODES_ATTRIBUTS, type SegmentDetail } from '@irap/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Photo, Route, Segment } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };
const attributs = Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, ATTRIBUTS[nom].valeurs[0]]));

async function preparer() {
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, ['valideur']);
  const route = await Route.create({ nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE });
  const campagne = await Campaign.create({ route: route._id, sens: 'aller', statut: 'terminee', date: new Date(), collecteur: compte._id });
  const segments = await Segment.insertMany(
    [0, 1, 2].map((numero) => ({
      campagne: campagne._id, numero, pkDebut: numero / 10, pkFin: (numero + 1) / 10, geometrie: TRACE,
      attributs: CODES_ATTRIBUTS.map((nom) => ({ nom, valeurIA: ATTRIBUTS[nom].valeurs[0], confiance: 0.9 })),
    })),
  );
  // Le segment n° 1 n'a pas de photo.
  for (const s of [segments[0]!, segments[2]!]) {
    await Photo.create({ clientId: crypto.randomUUID(), campagne: campagne._id, segment: s._id, fichier: 'x.jpg', position: { type: 'Point', coordinates: [10.5, 33.3] }, prisLe: new Date() });
  }
  const get = (url: string) => request(app).get(`/api/v1${url}`).set('Cookie', cookie);
  const lire = async (i: number) => (await get(`/segments/${String(segments[i]!._id)}`)).body as SegmentDetail;
  const valider = async (i: number, extra: object = {}) =>
    request(app).put(`/api/v1/segments/${String(segments[i]!._id)}/attributes`).set('Cookie', cookie)
      .send({ decision: 'valider', version: (await lire(i)).version, attributs, ...extra });
  return { campagne, get, lire, valider };
}

describe('photo inutilisable (US-209)', () => {
  it('note les 8 attributs « saisie à la main », même identiques à la proposition de l’IA', async () => {
    const { valider } = await preparer();
    const res = await valider(0, { photoInutilisable: true });
    expect(res.status).toBe(200);
    expect(res.body.photoInutilisable).toBe(true);
    expect(res.body.attributs.map((a: { origine: string }) => a.origine)).toEqual(Array(8).fill('manuelle'));
    // La proposition de l'IA est gardée.
    expect(res.body.attributs[0].valeurIA).toBe('presente');
  });

  it('une nouvelle validation sur photo utilisable retire la marque', async () => {
    const { valider } = await preparer();
    await valider(0, { photoInutilisable: true });
    const res = await valider(0);
    expect(res.body.photoInutilisable).toBe(false);
    expect(res.body.attributs[0].origine).toBe('validee');
  });

  it('refuse autre chose que oui ou non', async () => {
    const { valider } = await preparer();
    expect((await valider(0, { photoInutilisable: 'oui' })).status).toBe(400);
  });
});

describe('segments voisins et segments sans photo (US-209)', () => {
  it('donne la photo du segment photographié de chaque côté', async () => {
    const { lire } = await preparer();
    expect((await lire(1)).voisins.map((v) => v.numero)).toEqual([0, 2]);
    expect((await lire(0)).voisins.map((v) => v.numero)).toEqual([2]);
  });

  it('les segments sans photo ne sont listés que sur demande', async () => {
    const { campagne, get } = await preparer();
    const url = `/campaigns/${String(campagne._id)}/segments`;
    expect((await get(url)).body.segments).toHaveLength(2);
    expect((await get(`${url}?tous=1`)).body.segments).toHaveLength(3);
  });
});