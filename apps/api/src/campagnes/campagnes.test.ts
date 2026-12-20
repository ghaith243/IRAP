import type { Role, StatutCampagne } from '@irap/shared';
import bcrypt from 'bcryptjs';
import express from 'express';
import type { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { lireConfigAuth } from '../auth/configuration';
import { NOM_COOKIE, creerJeton } from '../auth/jeton';
import { Campaign, Parametre, Route, User } from '../models';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { CLE_PRECISION_MAX } from './reglages';

const auth = lireConfigAuth({ JWT_SECRET: 'secret-de-test-assez-long-pour-etre-accepte-123' });
const HACHE = bcrypt.hashSync('x', 4);
const app: express.Express = createApp(auth, { verifierIA: async () => 'ok' });

async function utilisateur(email: string, roles: Role[]) {
  const u = await User.create({ nom: email, email, motDePasseHache: HACHE, roles, actif: true });
  const cookie = `${NOM_COOKIE}=${await creerJeton(auth, { id: String(u._id), roles })}`;
  return { u, cookie };
}

async function route(nom = 'RN-test') {
  return Route.create({
    nom,
    classe: 'RN' as const,
    pkDebut: 0,
    pkFin: 5,
    trace: { type: 'LineString', coordinates: [[10.5, 33.3], [10.6, 33.4]] },
  });
}

async function campagne(
  collecteurId: Types.ObjectId,
  r: { _id: Types.ObjectId },
  extra: { statut?: StatutCampagne; vehicule?: string; pasPhotoKm?: number } = {},
) {
  return Campaign.create({ route: r._id, sens: 'aller' as const, date: new Date('2026-12-20T08:00:00Z'), collecteur: collecteurId, ...extra });
}

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

describe('accès aux campagnes', () => {
  it('exige une connexion : 401', async () => {
    expect((await request(app).get('/api/v1/campaigns')).status).toBe(401);
  });

  it('le valideur et le consultant lisent les campagnes (US-111), mais ne changent pas leur statut : 403', async () => {
    for (const role of ['valideur', 'consultant'] as Role[]) {
      const { cookie } = await utilisateur(`${role}@irap.local`, [role]);
      expect((await request(app).get('/api/v1/campaigns').set('Cookie', cookie)).status).toBe(200);
      expect((await request(app).get('/api/v1/campaigns/665f1c2e9b1e8a0012345678').set('Cookie', cookie)).status).toBe(404);
      expect((await request(app).patch('/api/v1/campaigns/665f1c2e9b1e8a0012345678/statut').set('Cookie', cookie).send({ statut: 'en_cours' })).status).toBe(403);
    }
  });
});

describe('GET /campaigns', () => {
  it('collecteur : ses campagnes preparee ou en_cours, pas les terminées ni celles des autres', async () => {
    const r = await route();
    const { u: moi, cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const { u: autre } = await utilisateur('autre@irap.local', ['collecteur']);
    await campagne(moi._id, r, { statut: 'preparee', vehicule: 'A' });
    await campagne(moi._id, r, { statut: 'en_cours', vehicule: 'B' });
    await campagne(moi._id, r, { statut: 'terminee', vehicule: 'C' });
    await campagne(moi._id, r, { statut: 'validee', vehicule: 'D' });
    await campagne(autre._id, r, { statut: 'preparee', vehicule: 'E' });

    const res = await request(app).get('/api/v1/campaigns').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.map((c: { vehicule: string }) => c.vehicule).sort()).toEqual(['A', 'B']);
    expect(res.body[0]).toEqual({
      id: expect.any(String),
      routeNom: 'RN-test',
      sens: 'aller',
      date: '2026-12-20T08:00:00.000Z',
      pasPhotoKm: 0.1,
      statut: expect.stringMatching(/preparee|en_cours/),
      vehicule: expect.any(String),
    });
  });

  it('administrateur : toutes les campagnes, tous statuts', async () => {
    const r = await route();
    const { u: a } = await utilisateur('a@irap.local', ['collecteur']);
    const { u: b } = await utilisateur('b@irap.local', ['collecteur']);
    const { cookie } = await utilisateur('admin@irap.local', ['administrateur']);
    await campagne(a._id, r, { statut: 'preparee' });
    await campagne(b._id, r, { statut: 'terminee' });
    await campagne(b._id, r, { statut: 'validee' });

    const res = await request(app).get('/api/v1/campaigns').set('Cookie', cookie);
    expect(res.body).toHaveLength(3);
  });

  it('un administrateur qui a aussi le rôle collecteur reçoit la liste de collecte : ses campagnes préparées ou en cours', async () => {
    const r = await route();
    const { u: autre } = await utilisateur('autre@irap.local', ['collecteur']);
    const { u: moi, cookie } = await utilisateur('double@irap.local', ['collecteur', 'administrateur']);
    await campagne(autre._id, r, { vehicule: 'autre' });
    await campagne(moi._id, r, { vehicule: 'moi' });
    await campagne(moi._id, r, { vehicule: 'finie', statut: 'terminee' });
    const res = await request(app).get('/api/v1/campaigns').set('Cookie', cookie);
    expect(res.body.map((c: { vehicule: string }) => c.vehicule)).toEqual(['moi']);
  });
});

describe('GET /campaigns/:id', () => {
  it('renvoie la campagne, sa route avec le tracé, et la précision maximale (20 m par défaut, paramètre créé)', async () => {
    const r = await route();
    const { u, cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const c = await campagne(u._id, r, { pasPhotoKm: 0.05, vehicule: 'Duster' });
    expect(await Parametre.countDocuments({ cle: CLE_PRECISION_MAX })).toBe(0);

    const res = await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      campagne: {
        id: String(c._id),
        sens: 'aller',
        pkDebut: 0,
        pkFin: 5,
        trace: { type: 'LineString', coordinates: [[10.5, 33.3], [expect.closeTo(10.6, 6), expect.closeTo(33.4, 6)]] },
        date: '2026-12-20T08:00:00.000Z',
        vehicule: 'Duster',
        pasPhotoKm: 0.05,
        statut: 'preparee',
        collecteur: { id: String(u._id), nom: 'moi@irap.local' },
      },
      route: {
        id: String(r._id),
        nom: 'RN-test',
        classe: 'RN',
        pkDebut: 0,
        pkFin: 5,
        trace: { type: 'LineString', coordinates: [[10.5, 33.3], [10.6, 33.4]] },
        tronconsComplets: false,
      },
      avancement: { photosRecues: 0, photosAttendues: 101 },
      couverture: { segments: 0, avecPhoto: 0, horsItineraire: 0 }, // créée directement en base, sans passer par l'API
      analyse: { analysees: 0, enAttente: 0, erreurs: 0 },
      etoiles: { calcules: 0, incomplets: 0, aRecalculer: false },
      transitionsPossibles: ['en_cours'],
      precisionMaxM: 20,
    });
    const cree = await Parametre.findOne({ cle: CLE_PRECISION_MAX }).lean();
    expect(cree?.valeur).toBe(20);
  });

  it('prend la valeur du paramètre quand il existe, et se rabat sur 20 si elle est absurde', async () => {
    const r = await route();
    const { u, cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const c = await campagne(u._id, r);
    await Parametre.create({ cle: CLE_PRECISION_MAX, valeur: 12 });
    expect((await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', cookie)).body.precisionMaxM).toBe(12);

    await Parametre.updateOne({ cle: CLE_PRECISION_MAX }, { valeur: -5 });
    expect((await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', cookie)).body.precisionMaxM).toBe(20);
  });

  it('404 quand un collecteur demande la campagne d’un autre (sans révéler qu’elle existe)', async () => {
    const r = await route();
    const { u: autre } = await utilisateur('autre@irap.local', ['collecteur']);
    const { cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const c = await campagne(autre._id, r);

    const res = await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', cookie);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('introuvable');
    const inexistante = await request(app).get('/api/v1/campaigns/665f1c2e9b1e8a0012345678').set('Cookie', cookie);
    expect(inexistante.body).toEqual(res.body);
  });

  it('404 sur un identifiant mal formé', async () => {
    const { cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    expect((await request(app).get('/api/v1/campaigns/pas-un-id').set('Cookie', cookie)).status).toBe(404);
  });

  it('renvoie le tracé de la route de CETTE campagne (celui que suit le faux GPS de la simulation), pas celui d’une autre', async () => {
    const r1 = await route('RN-un');
    const r2 = await Route.create({
      nom: 'RN-deux',
      classe: 'RN' as const,
      pkDebut: 0,
      pkFin: 5,
      trace: { type: 'LineString', coordinates: [[9.1, 34.2], [9.2, 34.3]] },
    });
    const { u, cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const c1 = await campagne(u._id, r1);
    const c2 = await campagne(u._id, r2);
    const un = await request(app).get(`/api/v1/campaigns/${c1._id}`).set('Cookie', cookie);
    const deux = await request(app).get(`/api/v1/campaigns/${c2._id}`).set('Cookie', cookie);
    expect(un.body.route).toMatchObject({ nom: 'RN-un', trace: { coordinates: [[10.5, 33.3], [10.6, 33.4]] } });
    expect(deux.body.route).toMatchObject({ nom: 'RN-deux', trace: { coordinates: [[9.1, 34.2], [9.2, 34.3]] } });
  });

  it('l’administrateur (même avec le rôle collecteur) peut lire la campagne de n’importe quel collecteur ; un collecteur seul : 404', async () => {
    const r = await route();
    const { u } = await utilisateur('moi@irap.local', ['collecteur']);
    const { cookie } = await utilisateur('admin@irap.local', ['administrateur']);
    const c = await campagne(u._id, r);
    expect((await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', cookie)).status).toBe(200);
    const { cookie: double } = await utilisateur('double@irap.local', ['collecteur', 'administrateur']);
    expect((await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', double)).status).toBe(200);
    const { cookie: autre } = await utilisateur('autre@irap.local', ['collecteur']);
    expect((await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', autre)).status).toBe(404);
  });
});

describe('PATCH /campaigns/:id/statut', () => {
  const patch = (cookie: string, id: unknown, corps: unknown) =>
    request(app).patch(`/api/v1/campaigns/${id}/statut`).set('Cookie', cookie).send(corps as object);

  it('preparee → en_cours puis en_cours → terminee', async () => {
    const r = await route();
    const { u, cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const c = await campagne(u._id, r);

    const demarre = await patch(cookie, c._id, { statut: 'en_cours' });
    expect(demarre.status).toBe(200);
    expect(demarre.body).toEqual({ id: String(c._id), statut: 'en_cours' });
    expect((await Campaign.findById(c._id).lean())?.statut).toBe('en_cours');

    expect((await patch(cookie, c._id, { statut: 'terminee' })).status).toBe(200);
    expect((await Campaign.findById(c._id).lean())?.statut).toBe('terminee');
  });

  it('409 pour toute transition interdite, et le statut ne change pas', async () => {
    const r = await route();
    const { u, cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const interdites: [StatutCampagne, StatutCampagne][] = [
      ['preparee', 'terminee'],
      ['preparee', 'validee'],
      ['preparee', 'preparee'],
      ['en_cours', 'preparee'],
      ['en_cours', 'en_cours'],
      ['en_cours', 'validee'],
      ['terminee', 'en_cours'],
      ['terminee', 'preparee'],
      ['terminee', 'validee'],
      ['validee', 'en_cours'],
    ];
    for (const [de, vers] of interdites) {
      const c = await campagne(u._id, r, { statut: de });
      const res = await patch(cookie, c._id, { statut: vers });
      expect(res.status, `${de} → ${vers}`).toBe(409);
      expect(res.body.code).toBe('transition_interdite');
      expect(res.body.details).toEqual({ de, vers, possibles: ({ preparee: ['en_cours'], en_cours: ['terminee'] } as Record<string, string[]>)[de] ?? [] });
      expect((await Campaign.findById(c._id).lean())?.statut).toBe(de);
    }
  });

  it('404 sur la campagne d’un autre collecteur, qui reste intacte', async () => {
    const r = await route();
    const { u: autre } = await utilisateur('autre@irap.local', ['collecteur']);
    const { cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const c = await campagne(autre._id, r);
    expect((await patch(cookie, c._id, { statut: 'en_cours' })).status).toBe(404);
    expect((await Campaign.findById(c._id).lean())?.statut).toBe('preparee');
  });

  it('400 sur un statut absent, inconnu ou qui n’est pas du texte', async () => {
    const r = await route();
    const { u, cookie } = await utilisateur('moi@irap.local', ['collecteur']);
    const c = await campagne(u._id, r);
    for (const corps of [{}, { statut: 'au_hasard' }, { statut: 3 }, { statut: { $ne: '' } }]) {
      expect((await patch(cookie, c._id, corps)).status).toBe(400);
    }
  });

  it('l’administrateur seul ne démarre pas une collecte : 409 avec aucune transition possible, rien ne bouge', async () => {
    const r = await route();
    const { u } = await utilisateur('moi@irap.local', ['collecteur']);
    const { cookie } = await utilisateur('admin@irap.local', ['administrateur']);
    const c = await campagne(u._id, r);
    const res = await patch(cookie, c._id, { statut: 'en_cours' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('transition_interdite');
    expect(res.body.details).toEqual({ de: 'preparee', vers: 'en_cours', possibles: [] });
    expect((await Campaign.findById(c._id).lean())?.statut).toBe('preparee');
  });

  it('un administrateur qui a aussi le rôle collecteur change le statut de SES campagnes ; pour les autres, seule la réouverture lui est permise', async () => {
    const r = await route();
    const { u: autre } = await utilisateur('autre@irap.local', ['collecteur']);
    const { u: moi, cookie } = await utilisateur('double@irap.local', ['collecteur', 'administrateur']);
    const sienne = await campagne(moi._id, r);
    const pasSienne = await campagne(autre._id, r);
    expect((await patch(cookie, sienne._id, { statut: 'en_cours' })).status).toBe(200);
    expect((await patch(cookie, pasSienne._id, { statut: 'en_cours' })).status).toBe(409);
    expect((await Campaign.findById(pasSienne._id).lean())?.statut).toBe('preparee');
  });
});
