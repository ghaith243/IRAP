/** Annotation des images d'entraînement, avec la base (IA-201). */
import { ATTRIBUTS, CODES_ATTRIBUTS } from '@irap/shared';
import mongoose from 'mongoose';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ImageEntrainement } from '../models';
import { JPEG, PHOTOS_DIR_TEST, connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { RESERVATION_MS, importerImages, prochaineImage } from './images';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const attributs = Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, ATTRIBUTS[nom].valeurs[0]!]));
const creer = (...fichiers: string[]) => ImageEntrainement.insertMany(fichiers.map((fichier) => ({ fichier })));

describe('importerImages', () => {
  it('copie les .jpg et ne touche pas aux images déjà importées', async () => {
    const dossier = mkdtempSync(path.join(tmpdir(), 'irap-images-'));
    writeFileSync(path.join(dossier, 't1_00001.jpg'), JPEG);
    writeFileSync(path.join(dossier, 'manifeste.csv'), 'fichier');
    expect(await importerImages(dossier, PHOTOS_DIR_TEST)).toEqual({ nouvelles: 1, dejaLa: 0 });
    expect(existsSync(path.join(PHOTOS_DIR_TEST, 'entrainement', 't1_00001.jpg'))).toBe(true);

    await ImageEntrainement.updateMany({}, { statut: 'ecartee' });
    writeFileSync(path.join(dossier, 't1_00002.JPG'), JPEG);
    expect(await importerImages(dossier, PHOTOS_DIR_TEST)).toEqual({ nouvelles: 1, dejaLa: 1 });
    expect(await ImageEntrainement.countDocuments({ statut: 'ecartee' })).toBe(1);
  });
});

describe('prochaineImage', () => {
  it('chacun reprend son image, et deux annotateurs n’ont pas la même', async () => {
    await creer('t_00002.jpg', 't_00001.jpg');
    const [a, b, c] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    const t0 = new Date();
    expect((await prochaineImage(a, t0))?.fichier).toBe('t_00001.jpg');
    expect((await prochaineImage(b, t0))?.fichier).toBe('t_00002.jpg');
    expect((await prochaineImage(a, t0))?.fichier).toBe('t_00001.jpg');
    expect(await prochaineImage(c, t0)).toBeNull();
    // Une image abandonnée est redonnée.
    expect((await prochaineImage(c, new Date(t0.getTime() + RESERVATION_MS + 1)))?.fichier).toBe('t_00001.jpg');
  });
});

describe('annoter par l’API', () => {
  it('enregistre, passe à la suivante, écarte, puis exporte seulement les images annotées', async () => {
    await creer('t_00001.jpg', 't_00002.jpg');
    const app = nouvelleApp();
    const { cookie, compte } = await connecterAvec(app, ['valideur', 'administrateur']);
    const api = (chemin: string) => `/api/v1/annotation${chemin}`;
    const suivante = async () => (await request(app).get(api('/next')).set('Cookie', cookie)).body;
    const decider = (id: string, corps: object) => request(app).put(api(`/images/${id}`)).set('Cookie', cookie).send(corps);

    const premiere = await suivante();
    expect(premiere).toMatchObject({ image: { fichier: 't_00001.jpg', trajet: 't', attributs: null }, avancement: { total: 2, annotees: 0, ecartees: 0 } });
    expect((await decider(premiere.image.id, { decision: 'annoter', attributs: { glissiere: 'presente' } })).status).toBe(400);
    expect((await decider(premiere.image.id, { decision: 'annoter', attributs, dureeS: 20 })).body).toMatchObject({ statut: 'annotee', attributs });
    const enBase = (await ImageEntrainement.findById(premiere.image.id).lean())!;
    expect(enBase.dureeS).toBe(20);
    expect(String(enBase.annotePar)).toBe(String(compte._id));

    // Revoir l'image sans durée garde le temps de la première annotation.
    await decider(premiere.image.id, { decision: 'annoter', attributs });
    expect((await ImageEntrainement.findById(premiere.image.id).lean())!.dureeS).toBe(20);

    const deuxieme = await suivante();
    expect(deuxieme.image.fichier).toBe('t_00002.jpg');
    expect((await decider(deuxieme.image.id, { decision: 'ecarter' })).body).toMatchObject({ statut: 'ecartee', attributs: null });
    expect(await suivante()).toEqual({ image: null, avancement: { total: 2, annotees: 1, ecartees: 1 } });

    const csv = await request(app).get(api('/export.csv')).set('Cookie', cookie);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.trim().split('\n')).toEqual([`fichier,${CODES_ATTRIBUTS.join(',')}`, `t_00001.jpg,${Object.values(attributs).join(',')}`]);
    expect((await decider(String(new mongoose.Types.ObjectId()), { decision: 'ecarter' })).status).toBe(404);
  });
});
