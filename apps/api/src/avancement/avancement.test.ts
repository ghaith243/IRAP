/** GET /campaigns/:id/progress (US-310). */
import type { AvancementKm } from '@irap/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Photo, Segment } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };

describe('GET /campaigns/:id/progress', () => {
  it('donne les kilomètres de la campagne et de la route', async () => {
    const app = nouvelleApp();
    const { compte, cookie } = await connecterAvec(app, ['consultant']);
    const route = new Types.ObjectId();
    const creer = async (statuts: ('valide' | 'a_valider')[]) => {
      const c = await Campaign.create({ route, sens: 'aller', statut: 'terminee', date: new Date('2026-12-20'), collecteur: compte._id });
      for (const [numero, statut] of statuts.entries()) {
        const s = await Segment.create({ campagne: c._id, numero, pkDebut: numero / 10, pkFin: (numero + 1) / 10, geometrie: TRACE, statut });
        await Photo.create({ clientId: crypto.randomUUID(), campagne: c._id, segment: s._id, fichier: 'x.jpg', pk: numero / 10, position: { type: 'Point', coordinates: [10.5, 33.3] }, prisLe: new Date() });
      }
      return c;
    };
    const premiere = await creer(['valide', 'a_valider']);
    await creer(['a_valider', 'valide']);

    const res = await request(app).get(`/api/v1/campaigns/${String(premiere._id)}/progress`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body as AvancementKm).toEqual({
      campagne: { photographies: 0.2, valides: 0.1, restants: 0.1 },
      route: { photographies: 0.2, valides: 0.2, restants: 0 },
    });
  });

  it('404 pour une campagne inconnue', async () => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['consultant']);
    expect((await request(app).get(`/api/v1/campaigns/${String(new Types.ObjectId())}/progress`).set('Cookie', cookie)).status).toBe(404);
  });
});
