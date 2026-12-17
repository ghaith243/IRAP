/** Réception des photos (US-109). */
import type { StatutCampagne } from '@irap/shared';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Photo, Route } from '../models';
import { JPEG, PHOTOS_DIR_TEST, connecterAvec, creerCompte, metadonneesPhoto, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

async function contexte(statut: StatutCampagne = 'en_cours') {
  await Photo.init(); // l'index unique sur clientId doit exister avant les envois simultanés
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, ['collecteur']);
  const route = await Route.create({ nom: 'RN-photos', classe: 'RN', pkDebut: 0, pkFin: 12.4, trace: { type: 'LineString', coordinates: [[10.5, 33.3], [10.6, 33.4]] } });
  const creer = (s: StatutCampagne, collecteur = compte._id) =>
    Campaign.create({ route: route._id, sens: 'aller', date: new Date('2026-12-20'), collecteur, statut: s });
  const id = String((await creer(statut))._id);
  const envoyer = (m: object, campagne = id, image: Buffer = JPEG, miniature: Buffer = JPEG) =>
    request(app)
      .post(`/api/v1/campaigns/${campagne}/photos`)
      .set('Cookie', cookie)
      .field('metadonnees', JSON.stringify(m))
      .attach('image', image, 'image.jpg')
      .attach('miniature', miniature, 'miniature.jpg');
  return { app, cookie, id, creer, envoyer };
}

describe('POST /campaigns/:id/photos', () => {
  it('enregistre la photo, ses métadonnées et ses deux fichiers, et renvoie l’accusé : 201', async () => {
    const { app, cookie, id, envoyer } = await contexte();
    const m = metadonneesPhoto(id);
    const res = await envoyer(m);
    expect(res.status).toBe(201);
    const photo = await Photo.findOne({ clientId: m.clientId }).lean();
    expect(res.body).toEqual({ photoId: String(photo!._id), clientId: m.clientId, segment: null });
    expect(photo).toMatchObject({
      fichier: `${id}/${m.clientId}.jpg`,
      miniature: `${id}/${m.clientId}_min.jpg`,
      position: { type: 'Point', coordinates: [10.5, 33.35] },
      precisionM: 5,
      capDeg: null,
      vitesseKmh: 62.5,
      statutIA: 'en_attente',
    });
    expect(photo!.prisLe.toISOString()).toBe(m.prisLe);
    expect(readFileSync(path.join(PHOTOS_DIR_TEST, photo!.fichier))).toEqual(JPEG);
    expect(existsSync(path.join(PHOTOS_DIR_TEST, photo!.miniature!))).toBe(true);

    const detail = await request(app).get(`/api/v1/campaigns/${id}`).set('Cookie', cookie);
    expect(detail.body.avancement.photosRecues).toBe(1);
  });

  it('une photo renvoyée reçoit le même accusé (200) et n’est pas enregistrée deux fois, même en parallèle', async () => {
    const { id, envoyer } = await contexte();
    const m = metadonneesPhoto(id);
    const premier = await envoyer(m);
    const second = await envoyer(m);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(premier.body);

    const n = metadonneesPhoto(id);
    const reponses = await Promise.all([envoyer(n), envoyer(n), envoyer(n)]);
    for (const r of reponses) expect([200, 201]).toContain(r.status);
    expect(new Set(reponses.map((r) => r.body.photoId)).size).toBe(1);
    expect(await Photo.countDocuments()).toBe(2);
    expect(readdirSync(path.join(PHOTOS_DIR_TEST, id)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('accepte les photos restantes d’une campagne terminée, mais pas celles d’une campagne préparée ou validée (409)', async () => {
    const { creer, envoyer } = await contexte();
    const essai = async (s: StatutCampagne) => {
      const c = String((await creer(s))._id);
      return (await envoyer(metadonneesPhoto(c), c)).status;
    };
    expect(await essai('terminee')).toBe(201);
    expect(await essai('preparee')).toBe(409);
    expect(await essai('validee')).toBe(409);
  });

  it('404 pour la campagne d’un autre collecteur, inconnue ou mal formée', async () => {
    const { creer, envoyer } = await contexte();
    const autre = await creerCompte(['collecteur']);
    const sienne = String((await creer('en_cours', autre._id))._id);
    for (const c of [sienne, '665f1c2e9b1e8a0012345678', 'pas-un-id']) expect((await envoyer(metadonneesPhoto(c), c)).status, c).toBe(404);
    expect(await Photo.countDocuments()).toBe(0);
  });

  it('409 si la photo est déjà enregistrée dans une autre campagne', async () => {
    const { id, creer, envoyer } = await contexte();
    const m = metadonneesPhoto(id);
    await envoyer(m);
    const b = String((await creer('en_cours'))._id);
    const res = await envoyer({ ...m, campagne: b }, b);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('photo_autre_campagne');
  });

  it('refuse des métadonnées invalides, une image qui n’est pas un JPEG ou absente : 400, et trop lourde : 413', async () => {
    const { app, cookie, id, envoyer } = await contexte();
    const invalide = await envoyer(metadonneesPhoto(id, { lat: 200 }));
    expect(invalide.status).toBe(400);
    expect(invalide.body.details).toHaveProperty('lat');
    expect((await envoyer(metadonneesPhoto(id), id, Buffer.from('<html>'))).body.details).toHaveProperty('image');
    const sansImage = await request(app).post(`/api/v1/campaigns/${id}/photos`).set('Cookie', cookie).field('metadonnees', JSON.stringify(metadonneesPhoto(id)));
    expect(sansImage.status).toBe(400);
    expect((await envoyer(metadonneesPhoto(id), id, Buffer.concat([JPEG, Buffer.alloc(10 * 1024 * 1024)]))).status).toBe(413);
    expect(await Photo.countDocuments()).toBe(0);
  });
});
