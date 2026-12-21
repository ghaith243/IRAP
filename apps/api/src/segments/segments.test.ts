/** Validation des segments par l'API, avec la base (US-206). */
import { ATTRIBUTS, CODES_ATTRIBUTS, type SegmentDetail, type Sens, type StatutCampagne } from '@irap/shared';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { majPropositions } from '../ia/analyse';
import { Campaign, Photo, Route, Segment } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };
/** Valeur n° `rang` de la liste de chaque attribut. */
const valeurs = (rang = 0) => Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, ATTRIBUTS[nom].valeurs[rang]!]));
const propositions = (rang: number, confiance: number) => CODES_ATTRIBUTS.map((nom) => ({ nom, valeur: ATTRIBUTS[nom].valeurs[rang]!, confiance }));

async function preparer({ sens = 'aller', statut = 'terminee' }: { sens?: Sens; statut?: StatutCampagne } = {}) {
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, ['valideur'], { nom: 'Vali Deur' });
  const route = await Route.create({ nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE });
  const campagne = await Campaign.create({ route: route._id, sens, statut, date: new Date('2026-12-20'), collecteur: compte._id });
  const segments = await Segment.insertMany(
    [0, 1, 2].map((numero) => ({ campagne: campagne._id, numero, pkDebut: numero / 10, pkFin: (numero + 1) / 10, geometrie: TRACE, attributs: CODES_ATTRIBUTS.map((nom) => ({ nom })) })),
  );
  // Le segment n° 1 n'a pas de photo.
  for (const s of [segments[0]!, segments[2]!]) {
    await Photo.create({
      clientId: crypto.randomUUID(),
      campagne: campagne._id,
      segment: s._id,
      fichier: 'x.jpg',
      pk: s.pkDebut,
      position: { type: 'Point', coordinates: [10.5, 33.3] },
      prisLe: new Date('2026-12-20T08:00:00Z'),
      statutIA: 'analysee',
      predictions: propositions(0, 0.6),
    });
    await majPropositions(s._id);
  }
  const lire = async (id: unknown) => (await request(app).get(`/api/v1/segments/${String(id)}`).set('Cookie', cookie)).body as SegmentDetail;
  const decider = (id: unknown, corps: object) => request(app).put(`/api/v1/segments/${String(id)}/attributes`).set('Cookie', cookie).send(corps);
  return { app, cookie, compte, campagne, id: segments[0]!._id, segments, lire, decider };
}

describe('GET /campaigns/:id/segments', () => {
  it('donne les segments avec photo, dans l’ordre du parcours, et le seuil', async () => {
    const aller = await preparer();
    const lister = async (p: typeof aller) => (await request(p.app).get(`/api/v1/campaigns/${String(p.campagne._id)}/segments`).set('Cookie', p.cookie)).body;
    const liste = await lister(aller);
    expect(liste.seuilConfiance).toBe(0.8);
    expect(liste.segments.map((s: { numero: number }) => s.numero)).toEqual([0, 2]);
    expect(liste.segments[0]).toMatchObject({ pkDebut: 0, pkFin: 0.1, statut: 'a_valider' });
    expect(liste.segments[0].photos).toHaveLength(1);
    // US-208 : la confiance la plus basse des propositions de l'IA.
    expect(liste.segments[0].confianceMin).toBe(0.6);

    await viderBase();
    expect((await lister(await preparer({ sens: 'retour' }))).segments.map((s: { numero: number }) => s.numero)).toEqual([2, 0]);
  });
});

describe('PUT /segments/:id/attributes', () => {
  it('valide : valeurs finales, origine de chacune, auteur et date, sans toucher à la proposition de l’IA', async () => {
    const { id, lire, decider, compte } = await preparer();
    const avant = await lire(id);
    expect(avant).toMatchObject({ statut: 'a_valider', controle: null });
    const res = await decider(id, { decision: 'valider', version: avant.version, dureeS: 8.5, attributs: { ...valeurs(0), glissiere: 'absente' } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ statut: 'valide', controle: { par: 'Vali Deur' } });
    expect(res.body.attributs[0]).toEqual({ nom: 'glissiere', valeurIA: 'presente', confiance: 0.6, valeurFinale: 'absente', origine: 'corrigee' });
    expect(res.body.attributs[1]).toMatchObject({ nom: 'obstacle', valeurIA: 'aucun', valeurFinale: 'aucun', origine: 'validee' });
    const s = (await Segment.findById(id).lean())!;
    expect(s.dureeControleS).toBe(8.5);
    expect(String(s.attributs[0]!.validePar)).toBe(String(compte._id));
    expect(s.attributs[0]!.valideLe).toBeInstanceOf(Date);
  });

  it('sans proposition de l’IA, la valeur est « manuelle »', async () => {
    const { segments, lire, decider } = await preparer();
    const id = segments[1]!._id;
    const res = await decider(id, { decision: 'valider', version: (await lire(id)).version, attributs: valeurs(1) });
    expect(res.body.attributs.every((a: { origine: string }) => a.origine === 'manuelle')).toBe(true);
  });

  it('rejette : aucune valeur finale, et on peut revenir sur cette décision', async () => {
    const { id, lire, decider } = await preparer();
    const valide = await decider(id, { decision: 'valider', version: (await lire(id)).version, attributs: valeurs(0) });
    const rejet = await decider(id, { decision: 'rejeter', version: valide.body.version });
    expect(rejet.status).toBe(200);
    expect(rejet.body.statut).toBe('rejete');
    expect(rejet.body.attributs[0]).toEqual({ nom: 'glissiere', valeurIA: 'presente', confiance: 0.6, valeurFinale: null, origine: 'ia' });
    const encore = await decider(id, { decision: 'valider', version: rejet.body.version, attributs: valeurs(0) });
    expect(encore.body.statut).toBe('valide');
  });

  it('409 si l’IA a changé sa proposition depuis l’ouverture : rien n’est enregistré', async () => {
    const { id, lire, decider } = await preparer();
    const { version } = await lire(id);
    await new Promise((r) => setTimeout(r, 5));
    await Photo.updateMany({}, { predictions: propositions(1, 0.9) });
    await majPropositions(id);
    const res = await decider(id, { decision: 'valider', version, attributs: valeurs(0) });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('segment_modifie');
    expect((await lire(id)).statut).toBe('a_valider');
  });

  it('400 pour une valeur hors liste, 404 pour un segment inconnu, 409 pour une campagne validée', async () => {
    const { id, lire, decider, campagne } = await preparer();
    const { version } = await lire(id);
    const refus = await decider(id, { decision: 'valider', version, attributs: { ...valeurs(0), voies: '12' } });
    expect(refus.status).toBe(400);
    expect(Object.keys(refus.body.details)).toEqual(['voies']);
    expect((await decider(new mongoose.Types.ObjectId(), { decision: 'rejeter', version })).status).toBe(404);
    expect((await decider('pas-un-id', { decision: 'rejeter', version })).status).toBe(404);
    await Campaign.updateOne({ _id: campagne._id }, { statut: 'validee' });
    expect((await decider(id, { decision: 'rejeter', version })).body.code).toBe('campagne_fermee');
  });
});
