/** Validation groupée par l'API (US-213). */
import { ATTRIBUTS, CODES_ATTRIBUTS, type ResultatGroupe, type SegmentValidable } from '@irap/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Photo, Route, Segment } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };

async function preparer() {
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, ['valideur']);
  const route = await Route.create({ nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE });
  const campagne = await Campaign.create({ route: route._id, sens: 'aller', statut: 'terminee', date: new Date('2026-12-20'), collecteur: compte._id });
  // Le segment 0 est sûr ; le segment 1 a un attribut sous le seuil (0,8).
  const segments = await Segment.insertMany(
    [0.9, 0.5].map((confiance, numero) => ({
      campagne: campagne._id,
      numero,
      pkDebut: numero / 10,
      pkFin: (numero + 1) / 10,
      geometrie: TRACE,
      attributs: CODES_ATTRIBUTS.map((nom, i) => ({ nom, valeurIA: ATTRIBUTS[nom].valeurs[0]!, confiance: i === 0 ? confiance : 0.95 })),
    })),
  );
  for (const s of segments) {
    await Photo.create({ clientId: crypto.randomUUID(), campagne: campagne._id, segment: s._id, fichier: 'x.jpg', pk: s.pkDebut, position: { type: 'Point', coordinates: [10.5, 33.3] }, prisLe: new Date() });
  }
  const url = `/api/v1/campaigns/${String(campagne._id)}/segments`;
  const lister = async () => (await request(app).get(`${url}/validables`).set('Cookie', cookie)).body as SegmentValidable[];
  const valider = (liste: unknown) => request(app).post(`${url}/validate`).set('Cookie', cookie).send({ segments: liste });
  return { segments, lister, valider };
}

describe('validation groupée', () => {
  it('ne propose et ne valide que les segments sans attribut à contrôler', async () => {
    const { segments, lister, valider } = await preparer();
    const liste = await lister();
    expect(liste.map((s) => s.id)).toEqual([String(segments[0]!._id)]);

    const douteux = await Segment.findById(segments[1]!._id).lean();
    const res = await valider([...liste, { id: String(douteux!._id), version: douteux!.updatedAt.toISOString() }]);
    expect(res.body as ResultatGroupe).toEqual({ valides: 1, ignores: 1 });

    const [sur, autre] = await Segment.find().sort({ numero: 1 }).lean();
    expect(sur!.statut).toBe('valide');
    expect(sur!.attributs.every((a) => a.origine === 'validee' && a.valeurFinale === a.valeurIA)).toBe(true);
    expect(autre!.statut).toBe('a_valider');
    expect(await lister()).toEqual([]);
  });

  it('ignore une version périmée et refuse une liste vide', async () => {
    const { lister, valider } = await preparer();
    const [s] = await lister();
    expect((await valider([{ id: s!.id, version: new Date(0).toISOString() }])).body).toEqual({ valides: 0, ignores: 1 });
    expect((await valider([])).status).toBe(400);
  });
});
