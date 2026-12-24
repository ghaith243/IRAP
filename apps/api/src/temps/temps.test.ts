/** GET /campaigns/:id/temps (US-212). */
import { CODES_ATTRIBUTS, type TempsCampagne } from '@irap/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, ImageEntrainement, Segment } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };

describe('GET /campaigns/:id/temps', () => {
  it('compare les segments contrôlés avec l’IA au codage à la main', async () => {
    const app = nouvelleApp();
    const { compte, cookie } = await connecterAvec(app, ['consultant']);
    const campagne = await Campaign.create({ route: new Types.ObjectId(), sens: 'aller', statut: 'terminee', date: new Date('2026-12-20'), collecteur: compte._id });

    const avecIa = [{ nom: CODES_ATTRIBUTS[0]!, valeurIA: null }, { nom: 'glissiere', valeurIA: 'absente' }];
    const segment = (numero: number, dureeControleS: number, autres: { statut?: 'rejete'; photoInutilisable?: boolean; attributs?: { nom: string; valeurIA: null }[] } = {}) => ({
      campagne: campagne._id, numero, pkDebut: numero, pkFin: numero + 0.1, geometrie: TRACE, statut: 'valide' as 'valide' | 'rejete', attributs: avecIa, dureeControleS, ...autres,
    });
    await Segment.create([
      segment(0, 20),
      segment(1, 40),
      segment(2, 900), // pause
      segment(3, 10, { statut: 'rejete' }),
      segment(4, 100, { photoInutilisable: true }),
      segment(5, 100, { attributs: [{ nom: 'glissiere', valeurIA: null }] }),
    ]);
    await ImageEntrainement.create([
      { fichier: 'a.jpg', statut: 'annotee', dureeS: 90 },
      { fichier: 'b.jpg', statut: 'annotee', dureeS: 20, preAnnotee: true },
    ]);

    const res = await request(app).get(`/api/v1/campaigns/${String(campagne._id)}/temps`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    const t = res.body as TempsCampagne;
    expect(t.avecIa).toEqual({ nombre: 2, moyenneS: 30, medianeS: 30 });
    expect(t.aLaMain).toEqual({ nombre: 1, moyenneS: 90, medianeS: 90 });
    expect(t.heuresGagnees).toBeCloseTo(120 / 3600);
  });

  it('404 pour une campagne inconnue', async () => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['consultant']);
    const res = await request(app).get(`/api/v1/campaigns/${String(new Types.ObjectId())}/temps`).set('Cookie', cookie);
    expect(res.status).toBe(404);
  });
});
