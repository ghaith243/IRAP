/** Réception des photos (US-109). */
import type { StatutCampagne } from '@irap/shared';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Parametre, Photo, Route, Segment } from '../models';
import { JPEG, PHOTOS_DIR_TEST, connecterAvec, creerCompte, metadonneesPhoto, nouvelleApp } from '../test/aides';
import { CLE_HORS_ITINERAIRE } from './reglages';
import { lireItineraire, rattacherCampagne } from './segments';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

async function contexte(statut: StatutCampagne = 'en_cours') {
  // Les index uniques (clientId ; campagne et numéro) doivent exister avant les envois simultanés.
  await Promise.all([Photo.init(), Segment.init()]);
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
    expect(res.body).toEqual({ photoId: String(photo!._id), clientId: m.clientId, segment: String(photo!.segment) });
    expect(photo).toMatchObject({
      fichier: `${id}/${m.clientId}.jpg`,
      miniature: `${id}/${m.clientId}_min.jpg`,
      position: { type: 'Point', coordinates: [10.55, 33.35] },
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
    expect(detail.body.analyse).toEqual({ analysees: 0, enAttente: 1, erreurs: 0 });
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

describe('rattachement aux segments (US-110)', () => {
  // Le tracé de test va de (10.5, 33.3) à (10.6, 33.4) : t = 0 au PK 0, t = 1 au PK 12,4.
  const sur = (t: number) => ({ lon: 10.5 + 0.1 * t, lat: 33.3 + 0.1 * t });
  const a = (secondes: number) => ({ prisLe: new Date(Date.UTC(2026, 11, 20, 8, 0, secondes)).toISOString() });
  const segmentDe = async (clientId: string) => {
    const p = await Photo.findOne({ clientId }).lean();
    return Segment.findById(p!.segment).lean();
  };

  it('crée les segments d’une ancienne campagne à sa première photo, une seule fois, et y range la photo', async () => {
    const { id, envoyer } = await contexte();
    const photos = [0, 0.5, 1].map((t) => metadonneesPhoto(id, sur(t)));
    const reponses = await Promise.all(photos.map((m) => envoyer(m)));
    expect(reponses.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(await Segment.countDocuments({ campagne: id })).toBe(124);
    expect((await segmentDe(photos[0]!.clientId))!.numero).toBe(0);
    expect([61, 62]).toContain((await segmentDe(photos[1]!.clientId))!.numero);
    expect((await segmentDe(photos[2]!.clientId))!.numero).toBe(123);
  });

  it('marque « hors itinéraire » une photo trop loin du tracé, selon le paramètre', async () => {
    const { app, cookie, id, envoyer } = await contexte();
    const loin = { lon: 10.551, lat: 33.35 }; // environ 70 m à l'est du tracé
    const m = metadonneesPhoto(id, loin);
    const res = await envoyer(m);
    expect(res.status).toBe(201);
    expect(res.body.segment).toBeNull();
    expect(await Photo.findOne({ clientId: m.clientId }).lean()).toMatchObject({ horsItineraire: true, segment: null, pk: null });
    const detail = await request(app).get(`/api/v1/campaigns/${id}`).set('Cookie', cookie);
    expect(detail.body.couverture).toEqual({ segments: 124, avecPhoto: 0, horsItineraire: 1 });

    await Parametre.updateOne({ cle: CLE_HORS_ITINERAIRE }, { valeur: 200 }, { upsert: true });
    expect((await envoyer(metadonneesPhoto(id, loin))).body.segment).not.toBeNull();
  });

  it('calcule la vitesse moyenne du segment, même si les photos arrivent dans le désordre', async () => {
    const { id, envoyer } = await contexte();
    const [p1, p2, p3] = [
      metadonneesPhoto(id, { ...sur(0.1), ...a(0), vitesseKmh: 40 }),
      metadonneesPhoto(id, { ...sur(0.2), ...a(10), vitesseKmh: 60 }),
      metadonneesPhoto(id, { ...sur(0.3), ...a(20), vitesseKmh: 80 }),
    ];
    for (const m of [p3, p1]) await envoyer(m);
    expect((await segmentDe(p3!.clientId))!.vitesseMoyenneKmh).toBe(60); // (40 + 80) / 2 : p2 manque encore
    await envoyer(p2!);
    expect((await segmentDe(p1!.clientId))!.vitesseMoyenneKmh).toBe(40);
    expect((await segmentDe(p2!.clientId))!.vitesseMoyenneKmh).toBe(50);
    expect((await segmentDe(p3!.clientId))!.vitesseMoyenneKmh).toBe(70);
  });

  it('rattacherCampagne range les photos reçues avant US-110, sans toucher aux attributs validés', async () => {
    const { id, envoyer } = await contexte();
    const m = metadonneesPhoto(id, { ...sur(0.5), vitesseKmh: 55 });
    await envoyer(m);
    const attendu = await segmentDe(m.clientId);
    await Segment.updateOne({ _id: attendu!._id }, { $set: { 'attributs.0.valeurFinale': 'presente', statut: 'valide' } });
    await Photo.updateOne({ clientId: m.clientId }, { segment: null, pk: null });

    const r = await rattacherCampagne((await lireItineraire(id))!, 30);
    expect(r).toEqual({ segments: 124, photos: 1, avecPhoto: 1, horsItineraire: 0 });
    const apres = await segmentDe(m.clientId);
    expect(apres).toMatchObject({ _id: attendu!._id, statut: 'valide', vitesseMoyenneKmh: 55 });
    expect(apres!.attributs[0]!.valeurFinale).toBe('presente');
  });
});

describe('parcourir les photos (US-111)', () => {
  const sur = (t: number) => ({ lon: 10.5 + 0.1 * t, lat: 33.3 + 0.1 * t });

  it('GET /campaigns/:id/photos : dans l’ordre des PK, inversé au retour, photos hors itinéraire à la fin', async () => {
    const { app, id, envoyer } = await contexte();
    const { cookie } = await connecterAvec(app, ['valideur']);
    const lire = () => request(app).get(`/api/v1/campaigns/${id}/photos`).set('Cookie', cookie);
    expect((await lire()).body).toEqual([]);

    await envoyer(metadonneesPhoto(id, { ...sur(0.5), capDeg: 40 }));
    await envoyer(metadonneesPhoto(id, { lon: 11, lat: 33.35 }));
    await envoyer(metadonneesPhoto(id, sur(0.1)));
    const { body } = await lire();
    expect(body.map((p: { horsItineraire: boolean }) => p.horsItineraire)).toEqual([false, false, true]);
    expect(body[0].pk).toBeCloseTo(1.24, 1);
    expect(body[1]).toMatchObject({ lat: expect.closeTo(33.35, 6), lon: expect.closeTo(10.55, 6), capDeg: 40, vitesseKmh: 62.5, precisionM: 5, prisLe: '2026-12-20T08:00:00.000Z' });
    expect(body[1].segment.pkDebut).toBeLessThanOrEqual(body[1].pk);
    expect(body[1].segment.pkFin).toBeGreaterThanOrEqual(body[1].pk);
    expect(body[2]).toMatchObject({ pk: null, segment: null });

    await Campaign.updateOne({ _id: id }, { sens: 'retour' });
    expect((await lire()).body[0].pk).toBeCloseTo(6.2, 1);
  });

  it('GET /photos/:id/file : l’image, ou la miniature avec ?size=thumb', async () => {
    const { app, id, envoyer } = await contexte();
    const { cookie } = await connecterAvec(app, ['consultant']);
    const mini = Buffer.concat([JPEG, Buffer.from('mini')]);
    const m = metadonneesPhoto(id);
    const { photoId } = (await envoyer(m, id, JPEG, mini)).body as { photoId: string };
    const lire = (suite: string) => request(app).get(`/api/v1/photos/${suite}`).set('Cookie', cookie);

    const image = await lire(`${photoId}/file`);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toBe('image/jpeg');
    expect(image.headers['cache-control']).toContain('private');
    expect(image.body).toEqual(JPEG);
    expect((await lire(`${photoId}/file?size=thumb`)).body).toEqual(mini);
    expect((await lire(`${photoId}/file?size=xl`)).status).toBe(400);

    for (const inconnue of ['665f1c2e9b1e8a0012345678', 'pas-un-id']) expect((await lire(`${inconnue}/file`)).status).toBe(404);
    rmSync(path.join(PHOTOS_DIR_TEST, id, `${m.clientId}.jpg`));
    const perdue = await lire(`${photoId}/file`);
    expect(perdue.status).toBe(404);
    expect(perdue.body.code).toBe('introuvable');
  });
});
