/** Étoiles par l'API, avec la base (US-301, US-302, US-306). Le calcul lui-même est testé dans packages/shared. */
import { CODES_ATTRIBUTS, type CarteEtoiles, type SegmentDangereux, type SegmentDetail } from '@irap/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Route, Segment } from '../models';
import { connecterAvec, nouvelleApp } from '../test/aides';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] };
/** Premier exemple du cahier des charges : SRS 12,4 et 3 étoiles à 90 km/h pour les occupants. */
const EXEMPLE: Record<string, string> = {
  glissiere: 'absente', obstacle: 'lt_5m', accotement: 'etroit', separation: 'marquage_visible',
  intersection: 'aucune', trottoir: 'absent', pietons_cyclistes: 'non', voies: '1',
};

async function preparer({ finTroncon = 1 } = {}) {
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, ['valideur', 'administrateur', 'consultant']);
  const route = await Route.create({
    nom: 'RN1', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE,
    troncons: [{ pkDebut: 0, pkFin: finTroncon, vitesseLimite: 90, pietonsAttendus: false, cyclistesAttendus: false }],
  });
  const campagne = await Campaign.create({ route: route._id, sens: 'aller', statut: 'terminee', date: new Date('2026-12-20'), collecteur: compte._id });
  const segments = await Segment.insertMany(
    [0, 1, 2, 3].map((numero) => ({
      campagne: campagne._id, numero, pkDebut: numero / 10, pkFin: (numero + 1) / 10, geometrie: TRACE, vitesseMoyenneKmh: 62,
      attributs: CODES_ATTRIBUTS.map((nom) => ({ nom })),
    })),
  );
  const api = (methode: 'get' | 'post' | 'put' | 'patch', chemin: string, corps?: object) => {
    const r = request(app)[methode](`/api/v1${chemin}`).set('Cookie', cookie);
    return corps ? r.send(corps) : r;
  };
  const lire = async (n: number) => (await api('get', `/segments/${String(segments[n]!._id)}`)).body as SegmentDetail;
  const decider = async (n: number, corps: object) =>
    (await api('put', `/segments/${String(segments[n]!._id)}/attributes`, { version: (await lire(n)).version, ...corps })).body as SegmentDetail;
  const valider = (n: number, extra: Record<string, string> = {}) => decider(n, { decision: 'valider', attributs: { ...EXEMPLE, ...extra } });
  const calculer = async () => (await api('post', `/campaigns/${String(campagne._id)}/compute`)).body;
  const etat = async () => (await api('get', `/campaigns/${String(campagne._id)}`)).body.etoiles;
  return { api, route, campagne, lire, decider, valider, calculer, etat };
}

describe('à la validation', () => {
  it('le segment reçoit ses scores et ses étoiles, avec le détail et la vitesse la plus élevée', async () => {
    const { valider, lire, etat } = await preparer();
    const s = await valider(0);
    expect(s.calcul).toMatchObject({
      vitesseKmh: 90,
      vitesseLimite: 90,
      resultats: {
        occupants: { statut: 'calcule', srs: 12.4, etoiles: 3 },
        motocyclistes: { statut: 'calcule', srs: 19.2, etoiles: 2 },
        pietons: { statut: 'non_applicable' },
        cyclistes: { statut: 'non_applicable' },
      },
    });
    expect((await lire(0)).calcul).toEqual(s.calcul);
    expect((s.calcul!.resultats.occupants as { termes: unknown[] }).termes[0]).toEqual({ type: 'sr', probabilite: 1.4, gravite: 6, facteurVitesse: 1, score: 8.4 });
    expect((await lire(1)).calcul).toBeNull();
    expect(await etat()).toEqual({ calcules: 1, incomplets: 3, aRecalculer: false });
  });

  it('des piétons visibles rendent aussi les voisins applicables, pas plus loin, sans périmer leur version', async () => {
    const { valider, lire } = await preparer();
    await valider(0);
    await valider(2);
    const avant = await lire(0);
    await valider(1, { pietons_cyclistes: 'oui' });
    await valider(3);
    const pietons = async (n: number) => (await lire(n)).calcul!.resultats.pietons;
    expect(await pietons(1)).toMatchObject({ srs: 20, etoiles: 1 });
    expect(await pietons(0)).toMatchObject({ srs: 10, etoiles: 2 });
    expect(await pietons(2)).toMatchObject({ srs: 10, etoiles: 2 });
    expect(await pietons(3)).toEqual({ statut: 'non_applicable' });
    expect((await lire(0)).version).toBe(avant.version);
  });

  it('un segment rejeté perd ses étoiles', async () => {
    const { valider, decider, etat } = await preparer();
    await valider(0);
    expect((await decider(0, { decision: 'rejeter' })).calcul).toBeNull();
    expect(await etat()).toEqual({ calcules: 0, incomplets: 4, aRecalculer: false });
  });

  it('sans tronçon, le segment est validé mais reste incomplet', async () => {
    const { valider } = await preparer({ finTroncon: 0.1 });
    expect((await valider(0)).calcul).not.toBeNull();
    expect(await valider(1)).toMatchObject({ statut: 'valide', calcul: null });
  });
});

describe('GET /campaigns/:id/stars', () => {
  it('donne tous les segments en GeoJSON : étoiles par catégorie, « non applicable » et « incomplet »', async () => {
    const { api, campagne, valider } = await preparer();
    await valider(1);
    const carte = (await api('get', `/campaigns/${String(campagne._id)}/stars`)).body as CarteEtoiles;
    expect(carte.type).toBe('FeatureCollection');
    expect(carte.features.map((f) => f.properties.numero)).toEqual([0, 1, 2, 3]);
    expect(carte.features[0]!.properties.etoiles).toBeNull();
    expect(carte.features[1]).toMatchObject({
      type: 'Feature',
      geometry: TRACE,
      properties: { pkDebut: 0.1, pkFin: 0.2, etoiles: { occupants: 3, motocyclistes: 2, pietons: null, cyclistes: null } },
    });
  });
});

describe('GET /campaigns/:id/stats', () => {
  it('kilomètres par niveau, incomplets à part, et la cible modifiable', async () => {
    const { api, campagne, valider } = await preparer();
    await valider(0); // occupants 3 étoiles
    await valider(1, { separation: 'marquage_efface', accotement: 'absent', intersection: 't_ou_x' }); // occupants 20,2 : 2 étoiles
    const lire = async () => (await api('get', `/campaigns/${String(campagne._id)}/stats`)).body;
    const stats = await lire();
    expect(stats.cible).toBe(0.75);
    expect(stats.categories.occupants).toEqual({ kmParEtoiles: [0, 0.1, 0.1, 0, 0], kmNonApplicable: 0, kmIncomplet: 0.2, kmTotal: 0.4, part3Plus: 0.5 });
    expect(stats.categories.pietons).toMatchObject({ kmNonApplicable: 0.2, part3Plus: null });
    await api('patch', '/parameters/stats.cible_3_etoiles', { valeur: 0.8 });
    expect((await lire()).cible).toBe(0.8);
  });
});

describe('GET /campaigns/:id/worst', () => {
  it('segments à 1 ou 2 étoiles, SRS décroissant, avec le facteur qui pèse le plus', async () => {
    const { api, campagne, valider } = await preparer();
    const pires = async (categorie: string) => api('get', `/campaigns/${String(campagne._id)}/worst?category=${categorie}`);
    await valider(0); // occupants 12,4 (3 étoiles), motocyclistes 19,2 (2 étoiles)
    await valider(1, { separation: 'marquage_efface', accotement: 'absent', intersection: 't_ou_x' }); // occupants 20,2 ; motocyclistes 33,2
    await valider(2, { glissiere: 'presente', separation: 'terre_plein' });

    const motos = (await pires('motocyclistes')).body as SegmentDangereux[];
    expect(motos.map(({ pkDebut, srs, etoiles }) => ({ pkDebut, srs, etoiles }))).toEqual([
      { pkDebut: 0.1, srs: 33.2, etoiles: 1 },
      { pkDebut: 0, srs: 19.2, etoiles: 2 },
    ]);
    expect(motos[0]!.facteur).toEqual({ type: 'sr', cause: 'obstacle à moins de 5 m sans glissière' });
    expect(((await pires('occupants')).body as SegmentDangereux[]).map((s) => s.srs)).toEqual([20.2]);
    expect((await pires('pietons')).body).toEqual([]);
    expect((await pires('camions')).status).toBe(400);
  });
});

describe('recalculer', () => {
  it('un paramètre modifié est signalé, puis pris en compte au recalcul', async () => {
    const { api, valider, calculer, etat, lire } = await preparer();
    await valider(0);
    await new Promise((r) => setTimeout(r, 5));
    await api('patch', '/parameters/ia.seuil_confiance', { valeur: 0.7 });
    expect((await etat()).aRecalculer).toBe(false);
    await api('patch', '/parameters/cf.gravite.occupants', { valeur: 5 });
    expect((await etat()).aRecalculer).toBe(true);
    expect((await lire(0)).calcul!.resultats.occupants).toMatchObject({ srs: 12.4, etoiles: 3 });
    expect(await calculer()).toEqual({ calcules: 1, incomplets: 3 });
    expect((await lire(0)).calcul!.resultats.occupants).toMatchObject({ srs: 13.4, etoiles: 2 });
    expect((await etat()).aRecalculer).toBe(false);
  });

  it('un tronçon modifié est signalé aussi ; des segments validés avant US-301 sont rattrapés', async () => {
    const { api, route, campagne, valider, calculer, etat, lire } = await preparer();
    await valider(0);
    await new Promise((r) => setTimeout(r, 5));
    await api('put', `/routes/${String(route._id)}/troncons`, { troncons: [{ pkDebut: 0, pkFin: 1, vitesseLimite: 50, pietonsAttendus: true }] });
    expect((await etat()).aRecalculer).toBe(true);
    await calculer();
    // 62 km/h au GPS dépasse la limite de 50.
    expect((await lire(0)).calcul).toMatchObject({ vitesseKmh: 62, vitesseLimite: 50, resultats: { pietons: { srs: 6, etoiles: 3 } } });

    await Segment.updateMany({ campagne: campagne._id }, { resultats: null, calculeLe: null });
    expect(await etat()).toEqual({ calcules: 0, incomplets: 4, aRecalculer: true });
  });
});
