import type { Role } from '@irap/shared';
import bcrypt from 'bcryptjs';
import express from 'express';
import { SignJWT } from 'jose';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { Route, User } from '../models';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { lireConfigAuth } from './configuration';
import { NOM_COOKIE, creerJeton } from './jeton';
import { exigerConnexion, exigerRole } from './middleware';
import { MESSAGE_IDENTIFIANTS } from './routes';

const auth = lireConfigAuth({ JWT_SECRET: 'secret-de-test-assez-long-pour-etre-accepte-123' });
const MOT_DE_PASSE = 'un-mot-de-passe-de-test';
const HACHE = bcrypt.hashSync(MOT_DE_PASSE, 4); // coût minimal : tests rapides

/** Une application neuve à chaque test : le compteur d'essais de connexion repart de zéro. */
const nouvelleApp = (config = auth) => createApp(config, { verifierIA: async () => 'ok' });
const login = (app: express.Express, email: string, motDePasse: string) =>
  request(app).post('/api/v1/auth/login').send({ email, motDePasse });
const cookieDe = (res: request.Response): string => {
  const brut = res.headers['set-cookie'] as unknown as string[] | undefined;
  return (brut ?? []).find((c) => c.startsWith(`${NOM_COOKIE}=`)) ?? '';
};
const valeurCookie = (res: request.Response) => cookieDe(res).split(';')[0]!;

async function creerUtilisateur(extra: Partial<{ nom: string; email: string; roles: Role[]; actif: boolean }> = {}) {
  return User.create({
    nom: 'Aïcha Test',
    email: 'aicha@irap.local',
    motDePasseHache: HACHE,
    roles: ['administrateur'],
    actif: true,
    ...extra,
  });
}

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

describe('POST /auth/login', () => {
  it('connecte l’utilisateur : cookie httpOnly, SameSite=Strict, Path=/api, et utilisateur sans mot de passe', async () => {
    const u = await creerUtilisateur({ roles: ['collecteur', 'valideur'] });
    const res = await login(nouvelleApp(), 'aicha@irap.local', MOT_DE_PASSE);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      utilisateur: {
        id: String(u._id),
        nom: 'Aïcha Test',
        email: 'aicha@irap.local',
        roles: ['collecteur', 'valideur'],
        doitChangerMotDePasse: false,
      },
    });
    const cookie = cookieDe(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api(;|$)/);
    expect(cookie).toMatch(/Max-Age=43200/);
    expect(cookie).not.toMatch(/Secure/i);
    // Le jeton ne figure jamais dans le corps de la réponse : il n'est lisible par aucun script.
    expect(JSON.stringify(res.body)).not.toContain(valeurCookie(res).split('=')[1]!);
  });

  it('ajoute Secure au cookie quand COOKIE_SECURE=true', async () => {
    await creerUtilisateur();
    const app = nouvelleApp({ ...auth, cookieSecure: true });
    expect(cookieDe(await login(app, 'aicha@irap.local', MOT_DE_PASSE))).toMatch(/; Secure/i);
  });

  it('accepte un email avec des majuscules et des espaces', async () => {
    await creerUtilisateur();
    expect((await login(nouvelleApp(), '  AICHA@irap.local ', MOT_DE_PASSE)).status).toBe(200);
  });

  it('refuse un mauvais mot de passe : 401, sans cookie', async () => {
    await creerUtilisateur();
    const res = await login(nouvelleApp(), 'aicha@irap.local', 'mauvais');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ code: 'identifiants_invalides', message: MESSAGE_IDENTIFIANTS, details: null });
    expect(cookieDe(res)).toBe('');
  });

  it('refuse un email inconnu avec exactement la même réponse, et fait quand même un bcrypt.compare', async () => {
    await creerUtilisateur();
    const app = nouvelleApp();
    const mauvaisMdp = await login(app, 'aicha@irap.local', 'mauvais');
    const espion = vi.spyOn(bcrypt, 'compare');
    const inconnu = await login(app, 'inconnu@irap.local', 'mauvais');
    expect(espion).toHaveBeenCalledTimes(1);
    espion.mockRestore();

    expect(inconnu.status).toBe(401);
    expect(inconnu.body).toEqual(mauvaisMdp.body);
  });

  it('refuse un compte désactivé, même avec le bon mot de passe, avec le même message', async () => {
    await creerUtilisateur({ actif: false });
    const res = await login(nouvelleApp(), 'aicha@irap.local', MOT_DE_PASSE);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe(MESSAGE_IDENTIFIANTS);
    expect(cookieDe(res)).toBe('');
  });

  it('refuse un corps invalide : 400 avec les champs fautifs', async () => {
    const app = nouvelleApp();
    for (const corps of [{}, { email: 'a@b.c' }, { motDePasse: 'x' }, { email: '', motDePasse: 'x' }]) {
      const res = await request(app).post('/api/v1/auth/login').send(corps);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('requete_invalide');
      expect(Object.keys(res.body.details).length).toBeGreaterThan(0);
    }
  });

  it('refuse une injection NoSQL (email ou mot de passe qui ne sont pas du texte)', async () => {
    await creerUtilisateur();
    const res = await request(nouvelleApp()).post('/api/v1/auth/login').send({ email: { $gt: '' }, motDePasse: MOT_DE_PASSE });
    expect(res.status).toBe(400);
  });

  it('renvoie 400 sur du JSON mal formé', async () => {
    const res = await request(nouvelleApp()).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('requete_invalide');
  });

  it('bloque la 11e tentative depuis la même adresse : 429', async () => {
    await creerUtilisateur();
    const app = nouvelleApp();
    for (let i = 1; i <= 10; i++) {
      expect((await login(app, 'aicha@irap.local', 'mauvais')).status).toBe(401);
    }
    const res = await login(app, 'aicha@irap.local', MOT_DE_PASSE);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('trop_de_tentatives');
  });

  it('ne compte pas les connexions réussies : 12 de suite passent', async () => {
    await creerUtilisateur();
    const app = nouvelleApp();
    for (let i = 1; i <= 12; i++) expect((await login(app, 'aicha@irap.local', MOT_DE_PASSE)).status).toBe(200);
  });

  it('compte l’adresse réelle donnée par un proxy privé (X-Forwarded-For)', async () => {
    await creerUtilisateur();
    const app = nouvelleApp();
    // Le client de test vient de 127.0.0.1 (réseau de confiance) : X-Forwarded-For est donc lu.
    for (let i = 1; i <= 10; i++) await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', '203.0.113.7').send({ email: 'a@b.c', motDePasse: 'x' });
    const memeClient = await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', '203.0.113.7').send({ email: 'a@b.c', motDePasse: 'x' });
    const autreClient = await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', '203.0.113.8').send({ email: 'a@b.c', motDePasse: 'x' });
    expect(memeClient.status).toBe(429);
    expect(autreClient.status).toBe(401);
  });
});

describe('GET /auth/me', () => {
  it('renvoie l’utilisateur connecté', async () => {
    const u = await creerUtilisateur();
    const app = nouvelleApp();
    const cookie = valeurCookie(await login(app, 'aicha@irap.local', MOT_DE_PASSE));
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.utilisateur).toEqual({
      id: String(u._id),
      nom: 'Aïcha Test',
      email: 'aicha@irap.local',
      roles: ['administrateur'],
      doitChangerMotDePasse: false,
    });
  });

  it('refuse l’absence de cookie : 401', async () => {
    const res = await request(nouvelleApp()).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('non_connecte');
  });

  it('refuse un jeton expiré : 401', async () => {
    const u = await creerUtilisateur();
    const expire = await new SignJWT({ roles: ['administrateur'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(u._id))
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(auth.secret);
    expect((await request(nouvelleApp()).get('/api/v1/auth/me').set('Cookie', `${NOM_COOKIE}=${expire}`)).status).toBe(401);
  });

  it('refuse un jeton falsifié (autre secret, ou rôles modifiés) : 401', async () => {
    const u = await creerUtilisateur({ roles: ['consultant'] });
    const autre = lireConfigAuth({ JWT_SECRET: 'un-tout-autre-secret-de-test-assez-long-456' });
    const signeAilleurs = await creerJeton(autre, { id: String(u._id), roles: ['administrateur'] });
    const valide = await creerJeton(auth, { id: String(u._id), roles: ['consultant'] });
    const [entete, , signature] = valide.split('.');
    const charge = Buffer.from(JSON.stringify({ sub: String(u._id), roles: ['administrateur'] })).toString('base64url');
    const app = nouvelleApp();
    for (const faux of [signeAilleurs, `${entete}.${charge}.${signature}`]) {
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', `${NOM_COOKIE}=${faux}`)).status).toBe(401);
    }
  });

  it('prend les rôles dans la base, pas dans le jeton', async () => {
    const u = await creerUtilisateur({ roles: ['administrateur'] });
    const app = nouvelleApp();
    const cookie = valeurCookie(await login(app, 'aicha@irap.local', MOT_DE_PASSE));
    await User.updateOne({ _id: u._id }, { roles: ['consultant'] });
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
    expect(res.body.utilisateur.roles).toEqual(['consultant']);
  });

  it('refuse tout de suite un compte désactivé ou supprimé après sa connexion', async () => {
    const u = await creerUtilisateur();
    const app = nouvelleApp();
    const cookie = valeurCookie(await login(app, 'aicha@irap.local', MOT_DE_PASSE));
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status).toBe(200);

    await User.updateOne({ _id: u._id }, { actif: false });
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status).toBe(401);

    await User.updateOne({ _id: u._id }, { actif: true });
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status).toBe(200);
    await User.deleteOne({ _id: u._id });
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('refuse un sub qui n’est pas un identifiant valide', async () => {
    const jeton = await creerJeton(auth, { id: 'pas-un-objectid', roles: ['administrateur'] });
    expect((await request(nouvelleApp()).get('/api/v1/auth/me').set('Cookie', `${NOM_COOKIE}=${jeton}`)).status).toBe(401);
  });
});

describe('POST /auth/logout', () => {
  it('efface le cookie : 204', async () => {
    await creerUtilisateur();
    const app = nouvelleApp();
    const cookie = valeurCookie(await login(app, 'aicha@irap.local', MOT_DE_PASSE));
    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie);
    expect(res.status).toBe(204);
    const efface = cookieDe(res);
    expect(efface).toMatch(new RegExp(`^${NOM_COOKIE}=;`));
    expect(efface).toMatch(/Path=\/api/);
    expect(efface).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('exigerRole', () => {
  /** Mini-application : une route réservée aux administrateurs, une autre aux collecteurs ou valideurs. */
  const appRoles = () => {
    const app = express();
    app.get('/admin', exigerConnexion(auth), exigerRole('administrateur'), (_req, res) => res.json({ ok: true }));
    app.get('/terrain', exigerConnexion(auth), exigerRole('collecteur', 'valideur'), (_req, res) => res.json({ ok: true }));
    return app;
  };
  const cookiePour = async (roles: Role[], email: string) => {
    const u = await creerUtilisateur({ roles, email });
    return `${NOM_COOKIE}=${await creerJeton(auth, { id: String(u._id), roles: [] })}`;
  };

  it('laisse passer le bon rôle', async () => {
    const res = await request(appRoles()).get('/admin').set('Cookie', await cookiePour(['administrateur'], 'a@irap.local'));
    expect(res.status).toBe(200);
  });

  it('répond 403 quand aucun rôle n’est en commun', async () => {
    const res = await request(appRoles()).get('/admin').set('Cookie', await cookiePour(['collecteur'], 'c@irap.local'));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('interdit');
  });

  it('répond 401 sans connexion, avant même de regarder les rôles', async () => {
    expect((await request(appRoles()).get('/admin')).status).toBe(401);
  });

  it('utilise les rôles relus en base, pas ceux du jeton : un rôle retiré agit tout de suite', async () => {
    const u = await creerUtilisateur({ roles: ['administrateur'] });
    const app = express();
    app.get('/admin', exigerConnexion(auth), exigerRole('administrateur'), (_req, res) => res.json({ ok: true }));
    // Le jeton annonce « administrateur » et reste valide ; seule la base change.
    const cookie = `${NOM_COOKIE}=${await creerJeton(auth, { id: String(u._id), roles: ['administrateur'] })}`;
    expect((await request(app).get('/admin').set('Cookie', cookie)).status).toBe(200);

    await User.updateOne({ _id: u._id }, { roles: ['consultant'] });
    expect((await request(app).get('/admin').set('Cookie', cookie)).status).toBe(403);

    // Et inversement : un rôle ajouté en base agit tout de suite, même si le jeton ne le contient pas.
    const jetonConsultant = `${NOM_COOKIE}=${await creerJeton(auth, { id: String(u._id), roles: ['consultant'] })}`;
    await User.updateOne({ _id: u._id }, { roles: ['administrateur'] });
    expect((await request(app).get('/admin').set('Cookie', jetonConsultant)).status).toBe(200);
  });

  it('accepte un utilisateur qui cumule plusieurs rôles dès qu’un seul correspond', async () => {
    const cookie = await cookiePour(['consultant', 'valideur'], 'm@irap.local');
    expect((await request(appRoles()).get('/terrain').set('Cookie', cookie)).status).toBe(200);
    expect((await request(appRoles()).get('/admin').set('Cookie', cookie)).status).toBe(403);
  });
});

describe('GET /routes et /health', () => {
  it('/routes exige une connexion : 401 sans cookie', async () => {
    const res = await request(nouvelleApp()).get('/api/v1/routes');
    expect(res.status).toBe(401);
  });

  it('/routes répond 200 avec une session valide', async () => {
    await creerUtilisateur();
    await Route.create({
      nom: 'RN-test',
      classe: 'RN',
      pkDebut: 0,
      pkFin: 5,
      trace: { type: 'LineString', coordinates: [[10.5, 33.3], [10.6, 33.4]] },
    });
    const app = nouvelleApp();
    const cookie = valeurCookie(await login(app, 'aicha@irap.local', MOT_DE_PASSE));
    const res = await request(app).get('/api/v1/routes').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.map((r: { nom: string }) => r.nom)).toEqual(['RN-test']);
  });

  it('/health reste public', async () => {
    expect((await request(nouvelleApp()).get('/api/v1/health')).status).toBe(200);
  });
});

describe('motDePasseHache ne sort jamais de l’API', () => {
  it('aucune réponse (connexion, me, routes, erreurs) ne le contient, ni le hachage', async () => {
    await creerUtilisateur();
    const app = nouvelleApp();
    const connexion = await login(app, 'aicha@irap.local', MOT_DE_PASSE);
    const cookie = valeurCookie(connexion);
    const reponses = [
      connexion,
      await login(app, 'aicha@irap.local', 'mauvais'),
      await request(app).get('/api/v1/auth/me').set('Cookie', cookie),
      await request(app).get('/api/v1/routes').set('Cookie', cookie),
      await request(app).get('/api/v1/auth/me'),
    ];
    for (const r of reponses) {
      const texte = JSON.stringify(r.body) + JSON.stringify(r.headers);
      expect(texte).not.toContain('motDePasseHache');
      expect(texte).not.toContain(HACHE);
      expect(texte).not.toMatch(/\$2[aby]\$/);
    }
    expect(mongoose.connection.readyState).toBe(1);
  });
});
