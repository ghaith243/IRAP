import type { Role } from '@irap/shared';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { User } from '../models';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { MOT_DE_PASSE, connecterAvec, creerCompte, nouvelleApp, ouvrirSession } from '../test/aides';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const nouveau = (extra: Record<string, unknown> = {}) => ({
  nom: 'Sami Ben Ali',
  email: 'sami@irap.local',
  roles: ['collecteur'],
  motDePasseTemporaire: 'temporaire-1234',
  ...extra,
});

async function administrateur() {
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, ['administrateur']);
  return { app, compte, cookie };
}

describe('GET /users', () => {
  it('liste les comptes avec nom, email, rôles, actif et dernière connexion, sans mot de passe', async () => {
    const { app, cookie } = await administrateur();
    await creerCompte(['collecteur', 'valideur'], { nom: 'Zied', email: 'zied@irap.local' });
    const res = await request(app).get('/api/v1/users').set('Cookie', cookie);

    expect(res.status).toBe(200);
    const zied = res.body.find((c: { email: string }) => c.email === 'zied@irap.local');
    expect(zied).toEqual({
      id: expect.any(String),
      nom: 'Zied',
      email: 'zied@irap.local',
      roles: ['collecteur', 'valideur'],
      actif: true,
      doitChangerMotDePasse: false,
      derniereConnexion: null,
    });
    const texte = JSON.stringify(res.body);
    expect(texte).not.toContain('motDePasseHache');
    expect(texte).not.toContain('versionJeton');
    expect(texte).not.toMatch(/\$2[aby]\$/);
  });

  it('met à jour derniereConnexion à chaque connexion réussie, pas après un échec', async () => {
    const { app, cookie } = await administrateur();
    const c = await creerCompte(['collecteur'], { email: 'c@irap.local' });
    const lire = async () =>
      (await request(app).get('/api/v1/users').set('Cookie', cookie)).body.find((x: { email: string }) => x.email === 'c@irap.local')
        .derniereConnexion as string | null;

    expect(await lire()).toBeNull();
    await request(app).post('/api/v1/auth/login').send({ email: c.email, motDePasse: 'mauvais' });
    expect(await lire()).toBeNull();

    await ouvrirSession(app, c.email);
    const premiere = await lire();
    expect(premiere).toMatch(/^\d{4}-\d\d-\d\dT/);
    await new Promise((r) => setTimeout(r, 15));
    await ouvrirSession(app, c.email);
    expect(Date.parse((await lire())!)).toBeGreaterThan(Date.parse(premiere!));
  });

  it('filtre par rôle et par activité', async () => {
    const { app, cookie } = await administrateur();
    await creerCompte(['collecteur'], { email: 'c1@irap.local' });
    await creerCompte(['collecteur', 'valideur'], { email: 'c2@irap.local', actif: false });
    await creerCompte(['consultant'], { email: 'm@irap.local' });
    const emails = async (q: string) =>
      ((await request(app).get(`/api/v1/users?${q}`).set('Cookie', cookie)).body as { email: string }[]).map((c) => c.email).sort();

    expect(await emails('role=collecteur')).toEqual(['c1@irap.local', 'c2@irap.local']);
    expect(await emails('role=collecteur&actif=true')).toEqual(['c1@irap.local']);
    expect(await emails('role=collecteur&actif=false')).toEqual(['c2@irap.local']);
    expect(await emails('role=valideur')).toEqual(['c2@irap.local']);
    expect(await emails('actif=false')).toEqual(['c2@irap.local']);
  });

  it('refuse un filtre invalide : 400', async () => {
    const { app, cookie } = await administrateur();
    expect((await request(app).get('/api/v1/users?role=chef').set('Cookie', cookie)).status).toBe(400);
    expect((await request(app).get('/api/v1/users?actif=peut-etre').set('Cookie', cookie)).status).toBe(400);
  });
});

describe('POST /users', () => {
  it('crée le compte : 201, email en minuscules, mot de passe à changer, jamais de mot de passe dans la réponse', async () => {
    const { app, cookie } = await administrateur();
    const res = await request(app).post('/api/v1/users').set('Cookie', cookie).send(nouveau({ email: ' Sami@IRAP.local ' }));

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      nom: 'Sami Ben Ali',
      email: 'sami@irap.local',
      roles: ['collecteur'],
      actif: true,
      doitChangerMotDePasse: true,
      derniereConnexion: null,
    });
    expect(JSON.stringify(res.body)).not.toContain('temporaire-1234');
    expect(JSON.stringify(res.body)).not.toContain('motDePasseHache');

    const enBase = await User.findById(res.body.id).select('+motDePasseHache').lean();
    expect(enBase?.doitChangerMotDePasse).toBe(true);
    expect(enBase?.motDePasseHache).toMatch(/^\$2[aby]\$/);
    expect(enBase?.motDePasseHache).not.toContain('temporaire-1234');
  });

  it('le nouveau compte peut se connecter avec le mot de passe temporaire', async () => {
    const { app, cookie } = await administrateur();
    await request(app).post('/api/v1/users').set('Cookie', cookie).send(nouveau());
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'sami@irap.local', motDePasse: 'temporaire-1234' });
    expect(res.status).toBe(200);
    expect(res.body.utilisateur.doitChangerMotDePasse).toBe(true);
  });

  it('refuse un email déjà pris : 409, même écrit autrement', async () => {
    const { app, cookie } = await administrateur();
    expect((await request(app).post('/api/v1/users').set('Cookie', cookie).send(nouveau())).status).toBe(201);
    for (const email of ['sami@irap.local', 'SAMI@Irap.Local', '  sami@irap.local  ']) {
      const res = await request(app).post('/api/v1/users').set('Cookie', cookie).send(nouveau({ email }));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('email_deja_utilise');
    }
    expect(await User.countDocuments({ email: 'sami@irap.local' })).toBe(1);
  });

  it('trois créations simultanées du même email : une seule réussit, les autres reçoivent 409', async () => {
    const { app, cookie } = await administrateur();
    await User.init(); // l'index unique doit exister avant la course
    const envois = await Promise.all([1, 2, 3].map(() => request(app).post('/api/v1/users').set('Cookie', cookie).send(nouveau())));
    expect(envois.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it.each([
    ['aucun rôle', { roles: [] }, 'roles'],
    ['un rôle inconnu', { roles: ['chef'] }, 'roles'],
    ['un mot de passe de 7 caractères', { motDePasseTemporaire: 'abcdefg' }, 'motDePasseTemporaire'],
    ['un mot de passe de 73 caractères', { motDePasseTemporaire: 'a'.repeat(73) }, 'motDePasseTemporaire'],
    ['un email invalide', { email: 'sami' }, 'email'],
    ['un nom vide', { nom: '' }, 'nom'],
    ['un champ interdit', { versionJeton: 5 }, 'versionJeton'],
  ])('400 avec %s', async (_, extra, champ) => {
    const { app, cookie } = await administrateur();
    const res = await request(app).post('/api/v1/users').set('Cookie', cookie).send(nouveau(extra));
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty(champ);
  });

  it('accepte les rôles cumulés et un mot de passe de 8 ou 72 caractères', async () => {
    const { app, cookie } = await administrateur();
    const a = await request(app)
      .post('/api/v1/users')
      .set('Cookie', cookie)
      .send(nouveau({ email: 'a@irap.local', roles: ['collecteur', 'valideur'], motDePasseTemporaire: 'a'.repeat(8) }));
    const b = await request(app)
      .post('/api/v1/users')
      .set('Cookie', cookie)
      .send(nouveau({ email: 'b@irap.local', motDePasseTemporaire: 'b'.repeat(72) }));
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.roles).toEqual(['collecteur', 'valideur']);
  });
});

describe('PATCH /users/:id', () => {
  it('modifie le nom, l’email et les rôles', async () => {
    const { app, cookie } = await administrateur();
    const c = await creerCompte(['collecteur']);
    const res = await request(app)
      .patch(`/api/v1/users/${c._id}`)
      .set('Cookie', cookie)
      .send({ nom: 'Nouveau Nom', email: 'NOUVEAU@irap.local', roles: ['valideur', 'consultant'] });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nom: 'Nouveau Nom', email: 'nouveau@irap.local', roles: ['valideur', 'consultant'] });
  });

  it('refuse un email déjà pris par un autre compte : 409 (le sien reste permis)', async () => {
    const { app, cookie } = await administrateur();
    const a = await creerCompte(['collecteur'], { email: 'a@irap.local' });
    await creerCompte(['collecteur'], { email: 'b@irap.local' });
    const res = await request(app).patch(`/api/v1/users/${a._id}`).set('Cookie', cookie).send({ email: 'B@irap.local' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('email_deja_utilise');
    expect((await request(app).patch(`/api/v1/users/${a._id}`).set('Cookie', cookie).send({ email: 'a@irap.local' })).status).toBe(200);
  });

  it('désactive puis réactive : le compte est conservé (pas de suppression)', async () => {
    const { app, cookie } = await administrateur();
    const c = await creerCompte(['collecteur']);
    expect((await request(app).patch(`/api/v1/users/${c._id}`).set('Cookie', cookie).send({ actif: false })).body.actif).toBe(false);
    expect(await User.countDocuments({ _id: c._id })).toBe(1);
    expect((await request(app).patch(`/api/v1/users/${c._id}`).set('Cookie', cookie).send({ actif: true })).body.actif).toBe(true);
    expect((await request(app).delete(`/api/v1/users/${c._id}`).set('Cookie', cookie)).status).toBe(404);
  });

  it('réinitialise le mot de passe : doitChangerMotDePasse repasse à vrai et l’ancien mot de passe ne marche plus', async () => {
    const { app, cookie } = await administrateur();
    const c = await creerCompte(['collecteur']);
    const res = await request(app)
      .patch(`/api/v1/users/${c._id}`)
      .set('Cookie', cookie)
      .send({ motDePasseTemporaire: 'reinitialise-5678' });
    expect(res.status).toBe(200);
    expect(res.body.doitChangerMotDePasse).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('reinitialise-5678');

    expect((await request(app).post('/api/v1/auth/login').send({ email: c.email, motDePasse: MOT_DE_PASSE })).status).toBe(401);
    const neuf = await request(app).post('/api/v1/auth/login').send({ email: c.email, motDePasse: 'reinitialise-5678' });
    expect(neuf.status).toBe(200);
    expect(neuf.body.utilisateur.doitChangerMotDePasse).toBe(true);
  });

  it('refuse un mot de passe temporaire trop court ou trop long, et les champs interdits : 400', async () => {
    const { app, cookie } = await administrateur();
    const c = await creerCompte(['collecteur']);
    const envoyer = (corps: object) => request(app).patch(`/api/v1/users/${c._id}`).set('Cookie', cookie).send(corps);
    expect((await envoyer({ motDePasseTemporaire: 'court' })).status).toBe(400);
    expect((await envoyer({ motDePasseTemporaire: 'x'.repeat(73) })).status).toBe(400);
    expect((await envoyer({ motDePasseHache: 'x' })).status).toBe(400);
    expect((await envoyer({ doitChangerMotDePasse: false })).status).toBe(400);
    expect((await envoyer({ versionJeton: 0 })).status).toBe(400);
    expect((await envoyer({})).status).toBe(400);
    expect((await envoyer({ roles: [] })).status).toBe(400);
  });

  it('404 pour un identifiant invalide ou inconnu', async () => {
    const { app, cookie } = await administrateur();
    expect((await request(app).patch('/api/v1/users/pas-un-id').set('Cookie', cookie).send({ nom: 'x' })).status).toBe(404);
    const inconnu = new mongoose.Types.ObjectId();
    expect((await request(app).patch(`/api/v1/users/${inconnu}`).set('Cookie', cookie).send({ nom: 'x' })).status).toBe(404);
  });

  describe('garde-fous', () => {
    it('un administrateur ne peut pas se désactiver lui-même : 409', async () => {
      const { app, compte, cookie } = await administrateur();
      await creerCompte(['administrateur'], { email: 'autre-admin@irap.local' });
      const res = await request(app).patch(`/api/v1/users/${compte._id}`).set('Cookie', cookie).send({ actif: false });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('garde_fou_administrateur');
      expect((await User.findById(compte._id).lean())?.actif).toBe(true);
    });

    it('un administrateur ne peut pas retirer son propre rôle administrateur : 409', async () => {
      const { app, compte, cookie } = await administrateur();
      await creerCompte(['administrateur'], { email: 'autre-admin@irap.local' });
      const res = await request(app).patch(`/api/v1/users/${compte._id}`).set('Cookie', cookie).send({ roles: ['collecteur'] });
      expect(res.status).toBe(409);
      expect((await User.findById(compte._id).lean())?.roles).toEqual(['administrateur']);
    });

    it('il peut en revanche s’ajouter un rôle, et changer son nom', async () => {
      const { app, compte, cookie } = await administrateur();
      const res = await request(app)
        .patch(`/api/v1/users/${compte._id}`)
        .set('Cookie', cookie)
        .send({ roles: ['administrateur', 'collecteur'], nom: 'Moi' });
      expect(res.status).toBe(200);
    });

    it('il peut désactiver ou rétrograder un autre administrateur tant que lui-même reste administrateur actif', async () => {
      const { app, cookie } = await administrateur();
      const autre = await creerCompte(['administrateur'], { email: 'autre-admin@irap.local' });
      expect((await request(app).patch(`/api/v1/users/${autre._id}`).set('Cookie', cookie).send({ roles: ['consultant'] })).status).toBe(200);
      expect((await request(app).patch(`/api/v1/users/${autre._id}`).set('Cookie', cookie).send({ actif: false })).status).toBe(200);
    });
  });

  describe('versionJeton : les anciens jetons tombent', () => {
    const version = async (id: unknown) => (await User.findById(id).lean())?.versionJeton ?? 0;

    it('après une réinitialisation de mot de passe, l’ancien jeton est refusé (401)', async () => {
      const { app, cookie } = await administrateur();
      const { compte, cookie: cookieCollecteur } = await connecterAvec(app, ['collecteur']);
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookieCollecteur)).status).toBe(200);

      await request(app).patch(`/api/v1/users/${compte._id}`).set('Cookie', cookie).send({ motDePasseTemporaire: 'reinitialise-5678' });
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookieCollecteur)).status).toBe(401);
      expect(await version(compte._id)).toBe(1);
    });

    it('après un changement de rôles, l’ancien jeton est refusé ; un autre nom ou le même jeu de rôles ne change rien', async () => {
      const { app, cookie } = await administrateur();
      const { compte, cookie: cookieCollecteur } = await connecterAvec(app, ['collecteur', 'valideur']);

      await request(app).patch(`/api/v1/users/${compte._id}`).set('Cookie', cookie).send({ nom: 'Autre nom', roles: ['valideur', 'collecteur'] });
      expect(await version(compte._id)).toBe(0);
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookieCollecteur)).status).toBe(200);

      await request(app).patch(`/api/v1/users/${compte._id}`).set('Cookie', cookie).send({ roles: ['collecteur'] });
      expect(await version(compte._id)).toBe(1);
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookieCollecteur)).status).toBe(401);
    });

    it('après une désactivation, l’ancien jeton reste refusé même si le compte est réactivé', async () => {
      const { app, cookie } = await administrateur();
      const { compte, cookie: cookieCollecteur } = await connecterAvec(app, ['collecteur']);

      await request(app).patch(`/api/v1/users/${compte._id}`).set('Cookie', cookie).send({ actif: false });
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookieCollecteur)).status).toBe(401);
      await request(app).patch(`/api/v1/users/${compte._id}`).set('Cookie', cookie).send({ actif: true });
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookieCollecteur)).status).toBe(401);
      // Une nouvelle connexion, elle, fonctionne.
      expect((await request(app).get('/api/v1/auth/me').set('Cookie', await ouvrirSession(app, compte.email))).status).toBe(200);
    });
  });
});

describe('un non-administrateur ne peut rien faire sur /users', () => {
  it.each(['collecteur', 'valideur', 'consultant'] as Role[])('403 pour %s sur GET, POST et PATCH', async (role) => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, [role]);
    const cible = await creerCompte(['consultant']);
    expect((await request(app).get('/api/v1/users').set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).post('/api/v1/users').set('Cookie', cookie).send(nouveau())).status).toBe(403);
    expect((await request(app).patch(`/api/v1/users/${cible._id}`).set('Cookie', cookie).send({ actif: false })).status).toBe(403);
    expect((await User.findById(cible._id).lean())?.actif).toBe(true);
  });
});
