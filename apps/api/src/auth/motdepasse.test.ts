import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { User } from '../models';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { MOT_DE_PASSE, connecterAvec, creerCompte, nouvelleApp, ouvrirSession } from '../test/aides';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const NOUVEAU = 'un-tout-nouveau-mot-de-passe';
const changer = (app: ReturnType<typeof nouvelleApp>, cookie: string | undefined, corps: unknown) => {
  const r = request(app).patch('/api/v1/auth/mot-de-passe');
  return (cookie ? r.set('Cookie', cookie) : r).send(corps as object);
};

describe('PATCH /auth/mot-de-passe', () => {
  it('change le mot de passe : l’ancien ne marche plus, le nouveau marche', async () => {
    const app = nouvelleApp();
    const { compte, cookie } = await connecterAvec(app, ['collecteur']);
    const res = await changer(app, cookie, { ancien: MOT_DE_PASSE, nouveau: NOUVEAU });
    expect(res.status).toBe(200);
    expect(res.body.utilisateur.doitChangerMotDePasse).toBe(false);

    expect((await request(app).post('/api/v1/auth/login').send({ email: compte.email, motDePasse: MOT_DE_PASSE })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email: compte.email, motDePasse: NOUVEAU })).status).toBe(200);
  });

  it('garde la session qui change le mot de passe ouverte, et ferme les autres sessions du compte', async () => {
    const app = nouvelleApp();
    const { compte, cookie } = await connecterAvec(app, ['collecteur']);
    const autreSession = await ouvrirSession(app, compte.email);

    const res = await changer(app, cookie, { ancien: MOT_DE_PASSE, nouveau: NOUVEAU });
    const brut = res.headers['set-cookie'] as unknown as string[];
    const nouveauCookie = brut[0]!.split(';')[0]!;

    expect((await request(app).get('/api/v1/auth/me').set('Cookie', nouveauCookie)).status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', autreSession)).status).toBe(401);
  });

  it('refuse un mauvais ancien mot de passe : 400, rien ne change', async () => {
    const app = nouvelleApp();
    const { compte, cookie } = await connecterAvec(app, ['collecteur']);
    const res = await changer(app, cookie, { ancien: 'mauvais-mot-de-passe', nouveau: NOUVEAU });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty('ancien');
    expect((await User.findById(compte._id).lean())?.versionJeton ?? 0).toBe(0);
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status).toBe(200);
  });

  it.each([
    ['trop court', 'court'],
    ['trop long', 'x'.repeat(73)],
    ['trop long en octets', 'é'.repeat(40)],
    ['identique à l’ancien', MOT_DE_PASSE],
    ['absent', undefined],
  ])('refuse un nouveau mot de passe %s : 400', async (_, nouveau) => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['collecteur']);
    const res = await changer(app, cookie, { ancien: MOT_DE_PASSE, nouveau });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty('nouveau');
  });

  it('refuse sans connexion : 401', async () => {
    expect((await changer(nouvelleApp(), undefined, { ancien: MOT_DE_PASSE, nouveau: NOUVEAU })).status).toBe(401);
  });
});

describe('mot de passe temporaire', () => {
  it('bloque toute route sauf /auth/me, /auth/mot-de-passe et /auth/logout, jusqu’au changement', async () => {
    const app = nouvelleApp();
    const { compte, cookie } = await connecterAvec(app, ['administrateur'], { doitChangerMotDePasse: true });

    const bloquee = await request(app).get('/api/v1/users').set('Cookie', cookie);
    expect(bloquee.status).toBe(403);
    expect(bloquee.body.code).toBe('mot_de_passe_a_changer');
    expect((await request(app).get('/api/v1/routes').set('Cookie', cookie)).body.code).toBe('mot_de_passe_a_changer');

    const moi = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
    expect(moi.status).toBe(200);
    expect(moi.body.utilisateur.doitChangerMotDePasse).toBe(true);
    expect((await request(app).post('/api/v1/auth/logout').set('Cookie', cookie)).status).toBe(204);

    const changement = await changer(app, cookie, { ancien: MOT_DE_PASSE, nouveau: NOUVEAU });
    expect(changement.status).toBe(200);
    const cookieNeuf = (changement.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    expect((await request(app).get('/api/v1/users').set('Cookie', cookieNeuf)).status).toBe(200);
    expect((await User.findById(compte._id).lean())?.doitChangerMotDePasse).toBe(false);
  });

  it('la connexion elle-même reste possible et annonce qu’il faut changer le mot de passe', async () => {
    const app = nouvelleApp();
    const c = await creerCompte(['collecteur'], { doitChangerMotDePasse: true });
    const res = await request(app).post('/api/v1/auth/login').send({ email: c.email, motDePasse: MOT_DE_PASSE });
    expect(res.status).toBe(200);
    expect(res.body.utilisateur.doitChangerMotDePasse).toBe(true);
  });

  it('le 401 passe avant le 403 : un jeton périmé n’apprend rien sur le compte', async () => {
    const app = nouvelleApp();
    const { compte, cookie } = await connecterAvec(app, ['administrateur'], { doitChangerMotDePasse: true });
    await User.updateOne({ _id: compte._id }, { $inc: { versionJeton: 1 } });
    expect((await request(app).get('/api/v1/users').set('Cookie', cookie)).status).toBe(401);
  });
});

describe('comptes d’avant US-102 (sans versionJeton ni doitChangerMotDePasse en base)', () => {
  it('se connectent et agissent normalement', async () => {
    const app = nouvelleApp();
    const c = await creerCompte(['administrateur']);
    await User.collection.updateOne({ _id: c._id }, { $unset: { versionJeton: '', doitChangerMotDePasse: '', derniereConnexion: '' } });
    const cookie = await ouvrirSession(app, c.email);
    expect((await request(app).get('/api/v1/users').set('Cookie', cookie)).status).toBe(200);
  });
});
