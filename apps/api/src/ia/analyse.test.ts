/** Analyse des photos en attente et propositions des segments, avec la base (US-205). */
import { ATTRIBUTS, CODES_ATTRIBUTS } from '@irap/shared';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { Photo, Segment } from '../models';
import { JPEG, PHOTOS_DIR_TEST } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { ESSAIS_MAX, TacheAnalyse, analyserEnAttente, majPropositions, refairePropositions } from './analyse';
import { ServiceIAInjoignable } from './client';
import { PredictionInvalide, type PredictionLue } from './prediction';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const campagne = new mongoose.Types.ObjectId();
/** Prédiction où chaque attribut prend la valeur n° `rang` de sa liste. */
const prediction = (rang = 0, confiance = 0.9): PredictionLue => ({
  versionModele: 'test-1',
  propositions: CODES_ATTRIBUTS.map((nom) => ({ nom, valeur: ATTRIBUTS[nom].valeurs[rang]!, confiance })),
});
const creerSegment = (numero = 0) =>
  Segment.create({
    campagne,
    numero,
    pkDebut: numero / 10,
    pkFin: (numero + 1) / 10,
    geometrie: { type: 'LineString', coordinates: [[10.5, 33.3], [10.5, 33.301]] },
    attributs: CODES_ATTRIBUTS.map((nom) => ({ nom })),
  });
async function creerPhoto(segment: mongoose.Types.ObjectId | null, extra: Record<string, unknown> = {}) {
  const clientId = crypto.randomUUID();
  mkdirSync(path.join(PHOTOS_DIR_TEST, 'ia'), { recursive: true });
  writeFileSync(path.join(PHOTOS_DIR_TEST, 'ia', `${clientId}.jpg`), JPEG);
  return Photo.create({
    clientId,
    campagne,
    segment,
    fichier: `ia/${clientId}.jpg`,
    position: { type: 'Point', coordinates: [10.5, 33.3] },
    prisLe: new Date('2026-12-20T08:00:00Z'),
    ...extra,
  });
}
const attributs = async (id: mongoose.Types.ObjectId) => (await Segment.findById(id).lean())!.attributs;
const passer = (analyser: () => Promise<PredictionLue>) => analyserEnAttente(analyser, PHOTOS_DIR_TEST);

describe('analyserEnAttente', () => {
  it('garde les 8 propositions sur la photo et sur son segment, sans valeur finale', async () => {
    const s = await creerSegment();
    const p = await creerPhoto(s._id);
    const analyser = vi.fn(async () => prediction());
    expect(await passer(analyser)).toBe(true);

    const photo = (await Photo.findById(p._id).lean())!;
    expect(photo).toMatchObject({ statutIA: 'analysee', versionModele: 'test-1', erreurIA: null });
    expect(photo.predictions).toHaveLength(8);
    expect(photo.analyseLe).toBeInstanceOf(Date);
    const a = await attributs(s._id);
    expect(a).toHaveLength(8);
    expect(a[0]).toMatchObject({ nom: 'glissiere', valeurIA: 'presente', confiance: 0.9, valeurFinale: null, origine: 'ia', validePar: null });

    // Une photo analysée ne l'est pas une deuxième fois.
    await passer(analyser);
    expect(analyser).toHaveBeenCalledTimes(1);
  });

  it('laisse de côté les photos hors itinéraire', async () => {
    await creerPhoto(null, { horsItineraire: true });
    const analyser = vi.fn(async () => prediction());
    expect(await passer(analyser)).toBe(true);
    expect(analyser).not.toHaveBeenCalled();
  });

  it('service injoignable : la photo reste en attente, sans compter d’essai', async () => {
    const p = await creerPhoto((await creerSegment())._id);
    expect(await passer(() => Promise.reject(new ServiceIAInjoignable('Service IA injoignable')))).toBe(false);
    expect(await Photo.findById(p._id).lean()).toMatchObject({ statutIA: 'en_attente', essaisIA: 0 });
  });

  it('service en panne : quelques essais, puis la photo passe en erreur', async () => {
    const p = await creerPhoto((await creerSegment())._id);
    const panne = () => Promise.reject(new Error('Erreur du service IA (500)'));
    for (let i = 1; i < ESSAIS_MAX; i++) {
      expect(await passer(panne)).toBe(false);
      expect(await Photo.findById(p._id).lean()).toMatchObject({ statutIA: 'en_attente', essaisIA: i });
    }
    expect(await passer(panne)).toBe(true);
    expect(await Photo.findById(p._id).lean()).toMatchObject({ statutIA: 'erreur', erreurIA: 'Erreur du service IA (500)' });
  });

  it('réponse refusée (valeur hors liste) ou fichier perdu : erreur tout de suite, et les autres photos sont analysées', async () => {
    const s = await creerSegment();
    const refusee = await creerPhoto(s._id, { prisLe: new Date('2026-12-20T07:00:00Z') });
    const perdue = await creerPhoto(s._id, { prisLe: new Date('2026-12-20T07:30:00Z'), fichier: 'ia/absente.jpg' });
    const bonne = await creerPhoto(s._id);
    const analyser = vi.fn(async () => prediction()).mockRejectedValueOnce(new PredictionInvalide('Valeur hors liste pour voies : 12'));
    expect(await passer(analyser)).toBe(true);
    const lire = async (id: mongoose.Types.ObjectId) => (await Photo.findById(id).lean())!;
    expect(await lire(refusee._id)).toMatchObject({ statutIA: 'erreur', erreurIA: 'Valeur hors liste pour voies : 12' });
    expect((await lire(perdue._id)).statutIA).toBe('erreur');
    expect((await lire(bonne._id)).statutIA).toBe('analysee');
  });
});

describe('propositions du segment', () => {
  const analysee = (rang: number, confiance: number) => ({ statutIA: 'analysee', predictions: prediction(rang, confiance).propositions });

  it('réunit les photos du segment', async () => {
    const s = await creerSegment();
    await creerPhoto(s._id, analysee(0, 0.9));
    await creerPhoto(s._id, analysee(1, 0.6));
    await majPropositions(s._id);
    expect((await attributs(s._id))[0]).toMatchObject({ valeurIA: 'presente', confiance: 0.45 });
  });

  it('ne change plus la valeur de l’IA d’un attribut contrôlé par un valideur, ni sa valeur finale', async () => {
    const s = await creerSegment();
    await creerPhoto(s._id, analysee(0, 0.9));
    await majPropositions(s._id);
    await Segment.updateOne({ _id: s._id }, { $set: { 'attributs.0.valeurFinale': 'absente', 'attributs.0.origine': 'corrigee' } });
    await Photo.updateMany({}, { predictions: prediction(1, 0.99).propositions });
    await majPropositions(s._id);
    const a = await attributs(s._id);
    expect(a[0]).toMatchObject({ valeurIA: 'presente', confiance: 0.9, valeurFinale: 'absente', origine: 'corrigee' });
    expect(a[1]).toMatchObject({ valeurIA: 'ge_5m', confiance: 0.99, origine: 'ia' });
  });

  it('refairePropositions suit une photo qui change de segment, sans toucher aux attributs contrôlés', async () => {
    const [s0, s1] = [await creerSegment(0), await creerSegment(1)];
    const p = await creerPhoto(s0._id, analysee(0, 0.9));
    await majPropositions(s0._id);
    await Segment.updateOne({ _id: s0._id }, { $set: { 'attributs.0.valeurFinale': 'presente', 'attributs.0.origine': 'validee' } });
    await Photo.updateOne({ _id: p._id }, { segment: s1._id });
    await refairePropositions(campagne);
    const [a0, a1] = [await attributs(s0._id), await attributs(s1._id)];
    expect(a0[0]).toMatchObject({ valeurIA: 'presente', valeurFinale: 'presente', origine: 'validee' });
    expect(a0[1]).toMatchObject({ valeurIA: null, confiance: null, origine: null });
    expect(a1[1]).toMatchObject({ valeurIA: 'aucun', confiance: 0.9, origine: 'ia' });
  });
});

describe('modèles', () => {
  it('refusent une valeur hors liste, de l’IA ou finale', async () => {
    const photo = new Photo({ clientId: 'x', campagne, fichier: 'f', position: { type: 'Point', coordinates: [10, 33] }, prisLe: new Date(), predictions: [{ nom: 'voies', valeur: '12', confiance: 0.9 }] });
    await expect(photo.validate()).rejects.toThrow(/hors liste/);
    const s = await creerSegment();
    s.attributs[0]!.valeurIA = 'large';
    await expect(s.validate()).rejects.toThrow(/hors liste/);
  });
});

describe('TacheAnalyse', () => {
  it('fait un seul passage à la fois, et un de plus si une photo est arrivée pendant ce temps', async () => {
    let finir: (v: boolean) => void = () => undefined;
    const passage = vi.fn(() => new Promise<boolean>((r) => (finir = r)));
    const tache = new TacheAnalyse(passage);
    const premier = tache.reveiller();
    await tache.reveiller();
    await tache.reveiller();
    expect(passage).toHaveBeenCalledTimes(1);
    finir(true);
    await vi.waitFor(() => expect(passage).toHaveBeenCalledTimes(2));
    finir(true);
    await premier;
    expect(passage).toHaveBeenCalledTimes(2);
  });
});
