/** GET /routes/:id/sections avec la base (US-404 à US-406). */
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Accident, Campaign, Route, Segment, Trafic } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

// Environ 2,5 km vers le nord : la longueur du tracé correspond aux PK.
const TRACE = {
  type: 'LineString' as const,
  coordinates: [
    [10.5, 33.3],
    [10.5, 33.3224825],
  ],
};

async function preparer() {
  const app = nouvelleApp();
  const { cookie } = await connecterAvec(app, ['administrateur']);
  const route = await Route.create({ nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 2.5, trace: TRACE });
  const accident = (pk: number, gravite: 'deces' | 'blessure_grave' | 'blessure_legere', date: string) =>
    Accident.create({ route: route._id, pk, date: new Date(`${date}T00:00:00Z`), gravite, usager: 'vehicule' });
  await accident(0.4, 'deces', '2018-01-01');
  await accident(1, 'blessure_grave', '2020-05-01');
  await accident(2.5, 'blessure_legere', '2021-12-31');
  const appeler = (requete = '') =>
    request(app)
      .get(`/api/v1/routes/${String(route._id)}/sections${requete}`)
      .set('Cookie', cookie);
  const lire = async (requete = '') => (await appeler(requete)).body;
  const changerLongueur = (valeur: number) => request(app).patch('/api/v1/parameters/risque.longueur_section_km').set('Cookie', cookie).send({ valeur });
  return { appeler, lire, changerLongueur };
}

describe('GET /routes/:id/sections', () => {
  it('sections de 1 km, la dernière plus courte, avec les accidents rattachés par leur PK', async () => {
    const { lire } = await preparer();
    const r = await lire();
    expect(r.longueurKm).toBe(1);
    expect(r.horsRoute).toBe(0);
    expect(
      r.sections.map((s: { pkDebut: number; pkFin: number; longueurKm: number; accidents: { total: number } }) => [
        s.pkDebut,
        s.pkFin,
        s.longueurKm,
        s.accidents.total,
      ]),
    ).toEqual([
      [0, 1, 1, 1],
      [1, 2, 1, 1],
      [2, 2.5, 0.5, 1],
    ]);
    expect(r.sections[0].accidents).toEqual({ total: 1, fsi: 1, fi: 1, deces: 1, blessure_grave: 0, blessure_legere: 0 });
    // Chaque section a sa portion du tracé, pour la carte (US-408).
    expect(r.sections.map((s: { geometrie: { type: string; coordinates: number[][] } | null }) => s.geometrie?.type)).toEqual([
      'LineString',
      'LineString',
      'LineString',
    ]);
    expect(r.sections[2].geometrie.coordinates.at(-1)[1]).toBeCloseTo(33.3224825, 5);
  });

  it('une nouvelle longueur redécoupe et rattache tout de suite', async () => {
    const { lire, changerLongueur } = await preparer();
    expect((await changerLongueur(0.5)).status).toBe(200);
    const r = await lire();
    expect(r.longueurKm).toBe(0.5);
    expect(r.sections.map((s: { accidents: { total: number } }) => s.accidents.total)).toEqual([1, 0, 1, 0, 1]);
    expect((await changerLongueur(0.01)).status).toBe(400);
  });
});

describe('période d’analyse (US-405)', () => {
  it('sans période : de la première à la dernière année d’accident, sans avertissement', async () => {
    const { lire } = await preparer();
    const r = await lire();
    expect(r.periode).toEqual({ debut: 2018, fin: 2021, nbAnnees: 4 });
    expect(r.anneesAccidents).toEqual({ min: 2018, max: 2021 });
    expect(r.avertissement).toBeNull();
    expect(r.sections[0].accidents).toMatchObject({ total: 1, fsi: 1, fi: 1 });
  });

  it('ne compte que les accidents de la période ; F&SI = décès + blessés graves, FI = décès ; avertit sous 3 ans', async () => {
    const { lire } = await preparer();
    const r = await lire('?debut=2020&fin=2021');
    expect(r.periode).toEqual({ debut: 2020, fin: 2021, nbAnnees: 2 });
    // Statistiques de la période (US-409) : les 2 années, même sans accident.
    expect(r.statistiques.parAnnee).toEqual([
      { annee: 2020, total: 1, fsi: 1, fi: 0 },
      { annee: 2021, total: 1, fsi: 0, fi: 0 },
    ]);
    expect(r.statistiques.parGravite).toEqual({ deces: 0, blessure_grave: 1, blessure_legere: 1 });
    expect(r.statistiques.parUsager.vehicule).toBe(2);
    expect(r.sections.map((s: { accidents: { total: number; fsi: number; fi: number } }) => [s.accidents.total, s.accidents.fsi, s.accidents.fi])).toEqual([
      [0, 0, 0],
      [1, 1, 0],
      [1, 0, 0],
    ]);
    expect(r.avertissement).toContain('2 ans');
    expect((await lire('?debut=2017&fin=2019')).avertissement).toBeNull();
  });

  it('400 pour une période à l’envers ou incomplète', async () => {
    const { appeler } = await preparer();
    expect((await appeler('?debut=2021&fin=2017')).body.details).toHaveProperty('fin');
    expect((await appeler('?debut=2019')).status).toBe(400);
  });
});

describe('densité et risque rapporté au trafic (US-406)', () => {
  it('l’exemple du cahier des charges : 1 km, 5 ans, 4 F&SI, TMJA 6 000 → 0,8 et ≈ 0,37 ; sans TMJA, densité seule et section signalée', async () => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['consultant']);
    const route = await Route.create({
      nom: 'RL941',
      classe: 'RL',
      pkDebut: 0,
      pkFin: 1,
      trace: {
        type: 'LineString',
        coordinates: [
          [10.5, 33.3],
          [10.5, 33.308993],
        ],
      },
    });
    const graves = ['2017-03-01', '2018-06-01', '2020-01-15', '2021-11-30'];
    for (const [i, date] of graves.entries()) {
      await Accident.create({
        route: route._id,
        pk: 0.1 + i * 0.2,
        date: new Date(`${date}T00:00:00Z`),
        gravite: i === 0 ? 'deces' : 'blessure_grave',
        usager: 'vehicule',
      });
    }
    await Accident.create({ route: route._id, pk: 0.5, date: new Date('2019-05-05T00:00:00Z'), gravite: 'blessure_legere', usager: 'pieton' });
    const lire = async () =>
      (
        await request(app)
          .get(`/api/v1/routes/${String(route._id)}/sections?debut=2017&fin=2021`)
          .set('Cookie', cookie)
      ).body;

    const sans = await lire();
    expect(sans.sections[0]).toMatchObject({ tmja: null, risqueTrafic: null });
    expect(sans.sections[0].densite).toBeCloseTo(0.8, 10);
    expect(sans.sansTmja).toBe(1);

    await Trafic.create({ route: route._id, tmja: 6000, annee: 2019 });
    const avec = await lire();
    expect(avec.sansTmja).toBe(0);
    expect(avec.sections[0].tmja).toEqual({ valeur: 6000, annee: 2019, portion: false });
    expect(avec.sections[0].densite).toBeCloseTo(0.8, 10);
    expect(avec.sections[0].risqueTrafic).toBeCloseTo(0.3653, 4);
    // Bornes par défaut : l'exemple est « rouge » (niveau 4) pour les deux mesures.
    expect(avec.sections[0].niveaux).toEqual({ densite: 4, risqueTrafic: 4 });
    expect(sans.sections[0].niveaux).toEqual({ densite: 4, risqueTrafic: null });
  });

  it('niveaux (US-407) : des bornes modifiées changent le classement tout de suite', async () => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['administrateur']);
    const route = await Route.create({
      nom: 'RL941',
      classe: 'RL',
      pkDebut: 0,
      pkFin: 1,
      trace: {
        type: 'LineString',
        coordinates: [
          [10.5, 33.3],
          [10.5, 33.308993],
        ],
      },
    });
    await Accident.create({ route: route._id, pk: 0.5, date: new Date('2020-01-01T00:00:00Z'), gravite: 'deces', usager: 'vehicule' });
    const lire = async () =>
      (
        await request(app)
          .get(`/api/v1/routes/${String(route._id)}/sections?debut=2020&fin=2020`)
          .set('Cookie', cookie)
      ).body;
    expect((await lire()).sections[0].niveaux.densite).toBe(5); // densité 1 : noir avec les bornes par défaut
    const r = await request(app)
      .patch('/api/v1/parameters/niveaux.densite')
      .set('Cookie', cookie)
      .send({ valeur: [2, 3, 4, 5] });
    expect(r.status).toBe(200);
    const apres = await lire();
    expect(apres.bornes.densite).toEqual([2, 3, 4, 5]);
    expect(apres.sections[0].niveaux.densite).toBe(1);
  });
});

describe('jeu fictif signalé (US-412)', () => {
  it('compte les accidents fictifs de la période et signale des TMJA fictifs', async () => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['consultant']);
    const route = await Route.create({
      nom: 'RN1',
      classe: 'RN',
      pkDebut: 0,
      pkFin: 1,
      trace: {
        type: 'LineString',
        coordinates: [
          [10.5, 33.3],
          [10.5, 33.308993],
        ],
      },
    });
    const accident = (pk: number, source: 'fictif' | 'saisie', date: string) =>
      Accident.create({ route: route._id, pk, date: new Date(`${date}T00:00:00Z`), gravite: 'deces', usager: 'vehicule', source });
    await accident(0.1, 'fictif', '2018-01-01');
    await accident(0.2, 'fictif', '2019-01-01');
    await accident(0.3, 'saisie', '2019-06-01');
    const lire = async (q: string) =>
      (
        await request(app)
          .get(`/api/v1/routes/${String(route._id)}/sections${q}`)
          .set('Cookie', cookie)
      ).body;
    expect((await lire('')).fictif).toEqual({ accidents: 2, trafic: false });
    expect((await lire('?debut=2019&fin=2019')).fictif).toEqual({ accidents: 1, trafic: false });
    await Trafic.create({ route: route._id, tmja: 5000, annee: 2019, source: 'fictif' });
    expect((await lire('')).fictif.trafic).toBe(true);
  });
});

describe('étoiles des sections, pour le croisement (US-410)', () => {
  it('prend la campagne la plus récente qui a des étoiles ; une section est « 1 ou 2 étoiles » si plus de la moitié l’est', async () => {
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['consultant']);
    const route = await Route.create({
      nom: 'RN1',
      classe: 'RN',
      pkDebut: 0,
      pkFin: 2,
      trace: {
        type: 'LineString',
        coordinates: [
          [10.5, 33.3],
          [10.5, 33.317986],
        ],
      },
    });
    const collecteur = new mongoose.Types.ObjectId();
    const ancienne = await Campaign.create({ route: route._id, sens: 'aller', date: new Date('2025-01-01'), collecteur });
    const recente = await Campaign.create({ route: route._id, sens: 'aller', date: new Date('2026-06-01'), collecteur });
    const sansEtoiles = await Campaign.create({ route: route._id, sens: 'aller', date: new Date('2026-12-01'), collecteur });
    const segment = (campagne: unknown, numero: number, etoiles: number | null) => ({
      campagne,
      numero,
      pkDebut: numero / 10,
      pkFin: (numero + 1) / 10,
      geometrie: {
        type: 'LineString',
        coordinates: [
          [10.5, 33.3 + numero * 0.0009],
          [10.5, 33.3 + (numero + 1) * 0.0009],
        ],
      },
      calculeLe: etoiles === null ? null : new Date(),
      resultats: etoiles === null ? null : { occupants: { etoiles } },
    });
    // Récente : PK 0 à 1 surtout à 1 ou 2 étoiles ; PK 1 à 2 à moitié notée seulement (4 segments sur 10).
    const etoiles = [1, 2, 1, 2, 2, 1, 3, 3, 4, 3, 3, 3, 4, 4, null, null, null, null, null, null];
    await Segment.collection.insertMany([
      ...etoiles.map((e, i) => segment(recente._id, i, e)),
      ...Array.from({ length: 20 }, (_, i) => segment(ancienne._id, i, 5)),
      ...Array.from({ length: 20 }, (_, i) => segment(sansEtoiles._id, i, null)),
    ]);
    const r = (
      await request(app)
        .get(`/api/v1/routes/${String(route._id)}/sections`)
        .set('Cookie', cookie)
    ).body;
    expect(r.campagneEtoiles).toEqual({ id: String(recente._id), date: '2026-06-01', sens: 'aller' });
    expect(r.sections.map((s: { etoiles: unknown }) => s.etoiles)).toEqual([
      { kmNotes: 1, kmFaibles: 0.6, classe: 'faibles' },
      { kmNotes: 0.4, kmFaibles: 0, classe: null },
    ]);
  });
});
