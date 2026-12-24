/** POST /segments/:id/simulate (US-308). */
import { ATTRIBUTS, CODES_ATTRIBUTS, type Simulation } from '@irap/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Route, Segment } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { calculerCampagne } from './calcul';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };

async function preparer() {
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, ['consultant']);
  const troncons = [{ pkDebut: 0, pkFin: 1, vitesseLimite: 90, pietonsAttendus: false, cyclistesAttendus: false }];
  const route = await Route.create({ nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE, troncons });
  const campagne = await Campaign.create({ route: route._id, sens: 'aller', statut: 'terminee', date: new Date('2026-12-20'), collecteur: compte._id });
  // La dernière valeur de chaque liste, sauf la glissière : absente.
  const attributs = CODES_ATTRIBUTS.map((nom) => ({ nom, valeurFinale: nom === 'glissiere' ? 'absente' : ATTRIBUTS[nom].valeurs.at(-1)! }));
  const segment = await Segment.create({ campagne: campagne._id, numero: 0, pkDebut: 0, pkFin: 0.1, geometrie: TRACE, statut: 'valide', attributs });
  const simuler = (mesures: unknown) => request(app).post(`/api/v1/segments/${String(segment._id)}/simulate`).set('Cookie', cookie).send({ mesures });
  return { campagne, segment, simuler };
}

describe('POST /segments/:id/simulate', () => {
  it('compare avant et après sans modifier le segment', async () => {
    const { campagne, segment, simuler } = await preparer();
    await calculerCampagne(campagne._id);
    const avant = await Segment.findById(segment._id).lean();
    const res = await simuler(['glissiere', 'terre_plein']);
    expect(res.status).toBe(200);
    const s = res.body as Simulation;
    const srs = (r: Simulation['avant']) => (r.occupants.statut === 'calcule' ? r.occupants.srs : NaN);
    expect(srs(s.apres)).toBeLessThan(srs(s.avant));
    expect(s.apres.pietons).toEqual({ statut: 'non_applicable' });
    expect(await Segment.findById(segment._id).lean()).toEqual(avant);
  });

  it('refuse un segment sans étoiles et une contre-mesure inconnue', async () => {
    const { simuler } = await preparer();
    expect((await simuler(['glissiere'])).status).toBe(409);
    expect((await simuler(['tunnel'])).status).toBe(400);
  });
});
