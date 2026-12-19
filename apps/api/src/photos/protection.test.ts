/** Une photo ne s'ouvre qu'avec une session valide et le bon rôle, même déjà vue ou avec un chemin direct (QL-501). */
import mongoose from 'mongoose';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Photo, User } from '../models';
import { JPEG, PHOTOS_DIR_TEST, connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

async function creerPhoto(fichier = 'protection/photo.jpg') {
  mkdirSync(path.join(PHOTOS_DIR_TEST, 'protection'), { recursive: true });
  writeFileSync(path.join(PHOTOS_DIR_TEST, 'protection', 'photo.jpg'), JPEG);
  const photo = await Photo.create({
    clientId: crypto.randomUUID(),
    campagne: new mongoose.Types.ObjectId(),
    fichier,
    position: { type: 'Point', coordinates: [10.5, 33.3] },
    prisLe: new Date('2026-12-20'),
  });
  return `/api/v1/photos/${String(photo._id)}/file`;
}

describe('une photo déjà vue', () => {
  it('est redemandée à l’API à chaque affichage : 304 avec une session, 401 sans', async () => {
    const app = nouvelleApp();
    const adresse = await creerPhoto();
    const { cookie } = await connecterAvec(app, ['valideur']);
    const vue = await request(app).get(adresse).set('Cookie', cookie);
    expect(vue.status).toBe(200);
    expect(vue.headers['cache-control']).toBe('private, no-cache');

    const etag = vue.headers.etag as string;
    expect((await request(app).get(adresse).set('Cookie', cookie).set('If-None-Match', etag)).status).toBe(304);
    const apres = await request(app).get(adresse).set('If-None-Match', etag);
    expect(apres.status).toBe(401);
    expect(apres.headers['cache-control']).toBe('no-store');
  });

  it('se ferme tout de suite si le compte est désactivé ou perd son rôle', async () => {
    const app = nouvelleApp();
    const adresse = await creerPhoto();
    const { compte, cookie } = await connecterAvec(app, ['valideur']);
    await User.updateOne({ _id: compte._id }, { roles: ['collecteur'] });
    expect((await request(app).get(adresse).set('Cookie', cookie)).status).toBe(403);
    await User.updateOne({ _id: compte._id }, { roles: ['valideur'], actif: false });
    expect((await request(app).get(adresse).set('Cookie', cookie)).status).toBe(401);
  });
});

describe('pas d’autre chemin vers les fichiers', () => {
  it('l’adresse du fichier sur le disque ne mène à rien, même connecté', async () => {
    const app = nouvelleApp();
    await creerPhoto();
    const { cookie } = await connecterAvec(app, ['valideur', 'administrateur']);
    for (const chemin of ['/data/photos/protection/photo.jpg', '/photos/protection/photo.jpg', '/api/v1/photos/protection/photo.jpg']) {
      expect((await request(app).get(chemin).set('Cookie', cookie)).status, chemin).toBe(404);
    }
  });

  it('un chemin qui sort du dossier des photos est refusé', async () => {
    const app = nouvelleApp();
    const adresse = await creerPhoto('../../etc/passwd');
    const { cookie } = await connecterAvec(app, ['valideur']);
    const res = await request(app).get(adresse).set('Cookie', cookie);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.text).not.toContain('root:');
  });
});

it('les réponses de l’API ne restent dans aucun cache', async () => {
  const app = nouvelleApp();
  const { cookie } = await connecterAvec(app, ['administrateur']);
  expect((await request(app).get('/api/v1/users').set('Cookie', cookie)).headers['cache-control']).toBe('no-store');
});
