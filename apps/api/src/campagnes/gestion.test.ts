/** Gestion des campagnes par l'administrateur (US-105) : création, avancement, modification, statut, suppression. */
import { STATUTS_CAMPAGNE, type Role, type StatutCampagne } from '@irap/shared';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Campaign, Photo, Route, Segment } from '../models';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { connecterAvec, creerCompte, nouvelleApp } from '../test/aides';

const TRONCONS_COMPLETS = [{ pkDebut: 0, pkFin: 12.4, vitesseLimite: 90, pietonsAttendus: false, cyclistesAttendus: false }];

async function route(nom = 'RN-gestion', extra: Record<string, unknown> = {}) {
  return Route.create({
    nom,
    classe: 'RN',
    pkDebut: 0,
    pkFin: 12.4,
    trace: { type: 'LineString', coordinates: [[10.5, 33.3], [10.6, 33.4]] },
    troncons: TRONCONS_COMPLETS,
    ...extra,
  });
}

async function campagne(collecteur: mongoose.Types.ObjectId, r: { _id: mongoose.Types.ObjectId }, extra: Record<string, unknown> = {}) {
  return Campaign.create({ route: r._id, sens: 'aller', date: new Date('2026-12-20T08:00:00Z'), collecteur, ...extra });
}

async function photo(c: { _id: mongoose.Types.ObjectId }, n: number) {
  return Photo.create({
    clientId: `photo-${n}-${Math.random()}`,
    campagne: c._id,
    fichier: `photos/${n}.jpg`,
    position: { type: 'Point', coordinates: [10.5, 33.3] },
    prisLe: new Date(),
  });
}

async function session(roles: Role[]) {
  const app = nouvelleApp();
  const { compte, cookie } = await connecterAvec(app, roles);
  return { app, cookie, compte };
}

const corps = (r: { _id: unknown }, collecteur: { _id: unknown }, extra: Record<string, unknown> = {}) => ({
  route: String(r._id),
  sens: 'aller',
  date: '2026-12-20',
  vehicule: 'Duster',
  pasPhotoKm: 0.1,
  collecteur: String(collecteur._id),
  ...extra,
});

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

describe('POST /campaigns', () => {
  it('crée une campagne préparée, avec son avancement (0 / 125) et sans avertissement quand les tronçons sont complets', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const res = await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      routeId: String(r._id),
      routeNom: 'RN-gestion',
      sens: 'aller',
      date: '2026-12-20T00:00:00.000Z',
      vehicule: 'Duster',
      pasPhotoKm: 0.1,
      statut: 'preparee',
      collecteur: { id: String(col._id), nom: col.nom },
      photosRecues: 0,
      photosAttendues: 125,
    });
    expect(res.body.avertissement).toBeUndefined();
    expect(await Campaign.countDocuments()).toBe(1);
  });

  it('applique les valeurs par défaut : pas de 0,1 km et véhicule vide', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const res = await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send({ route: String(r._id), sens: 'retour', date: '2026-12-20', collecteur: String(col._id) });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ sens: 'retour', pasPhotoKm: 0.1, vehicule: '' });
  });

  it('couvre toute la route par défaut, ou seulement les PK demandés', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const post = (extra: Record<string, unknown>) => request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col, extra));
    expect((await post({})).body).toMatchObject({ pkDebut: 0, pkFin: 12.4 });
    const partielle = await post({ pkDebut: 5, pkFin: 8 });
    expect(partielle.status).toBe(201);
    expect(partielle.body).toMatchObject({ pkDebut: 5, pkFin: 8, photosAttendues: 31 });
    for (const [extra, champ] of [[{ pkDebut: 8, pkFin: 5 }, 'pkFin'], [{ pkFin: 13 }, 'pkFin'], [{ pkDebut: -1 }, 'pkDebut'], [{ pkDebut: '5' }, 'pkDebut']] as const) {
      const res = await post(extra);
      expect(res.status, JSON.stringify(extra)).toBe(400);
      expect(res.body.details[champ]).toBeDefined();
    }
  });

  it('crée quand même une campagne sur une route aux tronçons incomplets, avec un avertissement', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route('RN-incomplete', { troncons: [{ pkDebut: 0, pkFin: 5, vitesseLimite: 50 }] });
    const col = await creerCompte(['collecteur']);
    const res = await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col));
    expect(res.status).toBe(201);
    expect(res.body.avertissement).toMatch(/tronçons.*incomplets/);
    expect(await Campaign.countDocuments()).toBe(1);
  });

  it('refuse un collecteur désactivé, sans le rôle collecteur, ou inexistant : 400 sur le champ collecteur', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const inactif = await creerCompte(['collecteur'], { actif: false });
    const valideur = await creerCompte(['valideur']);
    const adminSeul = await creerCompte(['administrateur']);
    for (const [compte, motif] of [[inactif, /désactivé/], [valideur, /rôle collecteur/], [adminSeul, /rôle collecteur/], [{ _id: new mongoose.Types.ObjectId() }, /n’existe pas/]] as const) {
      const res = await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, compte));
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('requete_invalide');
      expect(res.body.details.collecteur).toMatch(motif);
    }
    expect(await Campaign.countDocuments()).toBe(0);
  });

  it('accepte un compte qui cumule administrateur et collecteur', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const double = await creerCompte(['administrateur', 'collecteur']);
    expect((await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, double))).status).toBe(201);
  });

  it('refuse une route inexistante ou un identifiant mal formé : 400 sur le champ route', async () => {
    const { app, cookie } = await session(['administrateur']);
    const col = await creerCompte(['collecteur']);
    for (const mauvaise of [String(new mongoose.Types.ObjectId()), 'pas-un-id', 12, null]) {
      const res = await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send({ ...corps({ _id: new mongoose.Types.ObjectId() }, col), route: mauvaise });
      expect(res.status, String(mauvaise)).toBe(400);
      expect(res.body.details.route).toBeDefined();
    }
  });

  it('refuse un pas hors de 0,01 à 1 km (ou qui n’est pas un nombre) et accepte les bornes', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    for (const pas of [0.009, 0, -0.1, 1.01, 5, '0.1', null, Number.NaN]) {
      const res = await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col, { pasPhotoKm: pas }));
      expect(res.status, String(pas)).toBe(400);
      expect(res.body.details.pasPhotoKm).toMatch(/0,01 à 1 km|0.01 à 1 km/);
    }
    for (const pas of [0.01, 1]) {
      expect((await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col, { pasPhotoKm: pas }))).status).toBe(201);
    }
  });

  it('refuse un sens, une date ou un véhicule invalides, un champ inconnu et le statut', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const cas: [Record<string, unknown>, string][] = [
      [{ sens: 'travers' }, 'sens'],
      [{ date: 'demain' }, 'date'],
      [{ date: '2026-13-45' }, 'date'],
      [{ date: undefined }, 'date'],
      [{ vehicule: 'x'.repeat(101) }, 'vehicule'],
      [{ statut: 'en_cours' }, 'statut'],
      [{ _id: '1' }, '_id'],
    ];
    for (const [extra, champ] of cas) {
      const res = await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col, extra));
      expect(res.status, champ).toBe(400);
      expect(res.body.details[champ], champ).toBeDefined();
    }
    expect((await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send([])).status).toBe(400);
    expect(await Campaign.countDocuments()).toBe(0);
  });

  it('crée les segments de 100 m de la campagne, avec leurs 8 attributs vides (US-110)', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const post = (extra: Record<string, unknown>) => request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col, extra));
    const aller = (await post({})).body.id as string;
    const segments = await Segment.find({ campagne: aller }).sort({ numero: 1 }).lean();
    expect(segments).toHaveLength(124);
    expect(segments[0]).toMatchObject({ numero: 0, pkDebut: 0, pkFin: 0.1, statut: 'a_valider', vitesseMoyenneKmh: null });
    expect(segments[0]!.attributs).toHaveLength(8);
    expect(segments[0]!.attributs.every((a) => a.valeurFinale === null && a.valeurIA === null)).toBe(true);
    expect(segments.at(-1)).toMatchObject({ numero: 123, pkFin: 12.4 });

    // L'autre sens, ou une réévaluation, a ses propres segments ; une campagne partielle n'a que les siens.
    const retour = (await post({ sens: 'retour' })).body.id as string;
    expect(await Segment.countDocuments({ campagne: retour })).toBe(124);
    const partielle = (await post({ pkDebut: 5, pkFin: 8 })).body.id as string;
    expect(await Segment.countDocuments({ campagne: partielle })).toBe(30);
    expect(await Segment.countDocuments()).toBe(278);
    const detail = await request(app).get(`/api/v1/campaigns/${partielle}`).set('Cookie', cookie);
    expect(detail.body.couverture).toEqual({ segments: 30, avecPhoto: 0, horsItineraire: 0 });
  });
});

describe('GET /campaigns : vue de gestion', () => {
  it('l’administrateur reçoit toutes les campagnes, tous statuts, avec l’avancement (photos reçues / attendues)', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const a = await creerCompte(['collecteur']);
    const b = await creerCompte(['collecteur']);
    const c1 = await campagne(a._id, r, { statut: 'en_cours', vehicule: 'A' });
    await campagne(b._id, r, { statut: 'terminee', vehicule: 'B' });
    await campagne(b._id, r, { statut: 'validee', vehicule: 'C' });
    await photo(c1, 1);
    await photo(c1, 2);
    await photo(c1, 3);

    const res = await request(app).get('/api/v1/campaigns').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
    const parVehicule = Object.fromEntries(res.body.map((c: { vehicule: string }) => [c.vehicule, c]));
    expect(parVehicule.A).toMatchObject({ photosRecues: 3, photosAttendues: 125, collecteur: { id: String(a._id), nom: a.nom }, routeNom: 'RN-gestion', statut: 'en_cours' });
    expect(parVehicule.B).toMatchObject({ photosRecues: 0, photosAttendues: 125 });
  });

  it('filtre par statut, route et collecteur, et cumule les filtres', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r1 = await route('RN-un');
    const r2 = await route('RN-deux');
    const a = await creerCompte(['collecteur']);
    const b = await creerCompte(['collecteur']);
    await campagne(a._id, r1, { statut: 'preparee', vehicule: 'a1' });
    await campagne(a._id, r2, { statut: 'en_cours', vehicule: 'a2' });
    await campagne(b._id, r1, { statut: 'en_cours', vehicule: 'b1' });
    const veh = async (q: string) => (await request(app).get(`/api/v1/campaigns?${q}`).set('Cookie', cookie)).body.map((c: { vehicule: string }) => c.vehicule).sort();
    expect(await veh('statut=en_cours')).toEqual(['a2', 'b1']);
    expect(await veh(`route=${r1._id}`)).toEqual(['a1', 'b1']);
    expect(await veh(`collecteur=${a._id}`)).toEqual(['a1', 'a2']);
    expect(await veh(`statut=en_cours&route=${r1._id}&collecteur=${b._id}`)).toEqual(['b1']);
    expect(await veh('statut=terminee')).toEqual([]);
  });

  it('refuse un filtre mal formé : 400', async () => {
    const { app, cookie } = await session(['administrateur']);
    for (const q of ['statut=inconnu', 'route=pas-un-id', 'collecteur=1', 'statut=a&statut=b', 'vue=autre']) {
      expect((await request(app).get(`/api/v1/campaigns?${q}`).set('Cookie', cookie)).status, q).toBe(400);
    }
  });

  it('un collecteur garde sa vue : ses campagnes préparées ou en cours, sans avancement, et les filtres sont ignorés', async () => {
    const { app, cookie, compte } = await session(['collecteur']);
    const r = await route();
    const autre = await creerCompte(['collecteur']);
    await campagne(compte._id, r, { statut: 'preparee', vehicule: 'mienne' });
    await campagne(compte._id, r, { statut: 'terminee', vehicule: 'finie' });
    await campagne(autre._id, r, { vehicule: 'autre' });
    const res = await request(app).get(`/api/v1/campaigns?statut=terminee&collecteur=${autre._id}`).set('Cookie', cookie);
    expect(res.body.map((c: { vehicule: string }) => c.vehicule)).toEqual(['mienne']);
    expect(res.body[0].photosRecues).toBeUndefined();
    expect(res.body[0].collecteur).toBeUndefined();
  });

  it('le valideur et le consultant reçoivent toutes les campagnes commencées, avec leur avancement (US-111)', async () => {
    const r = await route();
    const col = await creerCompte(['collecteur']);
    for (const statut of ['preparee', 'en_cours', 'terminee', 'validee']) await campagne(col._id, r, { statut, vehicule: statut });
    const vehicules = (b: { vehicule: string }[]) => b.map((c) => c.vehicule).sort();
    for (const role of ['valideur', 'consultant'] as const) {
      const { app, cookie } = await session([role]);
      const res = await request(app).get('/api/v1/campaigns').set('Cookie', cookie);
      expect(vehicules(res.body)).toEqual(['en_cours', 'terminee', 'validee']);
      expect(res.body[0]).toMatchObject({ photosRecues: 0, photosAttendues: 125 });
      expect((await request(app).get('/api/v1/campaigns?vue=gestion').set('Cookie', cookie)).status).toBe(403);
    }
    // Un compte qui est aussi collecteur garde sa liste de collecte, et demande l'autre avec ?vue=consultation.
    const double = await session(['collecteur', 'valideur']);
    expect((await request(double.app).get('/api/v1/campaigns').set('Cookie', double.cookie)).body).toEqual([]);
    expect(vehicules((await request(double.app).get('/api/v1/campaigns?vue=consultation').set('Cookie', double.cookie)).body)).toHaveLength(3);
    const admin = await session(['administrateur']);
    expect((await request(admin.app).get('/api/v1/campaigns?vue=consultation').set('Cookie', admin.cookie)).status).toBe(403);
  });

  it('?vue=gestion donne la liste de gestion à un administrateur qui est aussi collecteur, et est refusée à un collecteur (403)', async () => {
    const r = await route();
    const autre = await creerCompte(['collecteur']);
    await campagne(autre._id, r);
    const double = await session(['administrateur', 'collecteur']);
    expect((await request(double.app).get('/api/v1/campaigns').set('Cookie', double.cookie)).body).toHaveLength(0);
    const gestion = await request(double.app).get('/api/v1/campaigns?vue=gestion').set('Cookie', double.cookie);
    expect(gestion.body).toHaveLength(1);
    expect(gestion.body[0].photosAttendues).toBe(125);

    const col = await session(['collecteur']);
    const refus = await request(col.app).get('/api/v1/campaigns?vue=gestion').set('Cookie', col.cookie);
    expect(refus.status).toBe(403);
  });
});

describe('GET /campaigns/:id : avancement et transitions possibles', () => {
  it('renvoie les photos reçues et attendues, le collecteur et les tronçons', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const c = await campagne(col._id, r, { statut: 'en_cours', pasPhotoKm: 0.2 });
    await photo(c, 1);
    const res = await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', cookie);
    expect(res.body.avancement).toEqual({ photosRecues: 1, photosAttendues: 63 }); // 12,4 / 0,2 = 62, plus 1
    expect(res.body.campagne.collecteur).toEqual({ id: String(col._id), nom: col.nom });
    expect(res.body.route.tronconsComplets).toBe(true);
  });

  it.each<[string, Role[], boolean, StatutCampagne, StatutCampagne[]]>([
    ['collecteur, sa campagne préparée', ['collecteur'], true, 'preparee', ['en_cours']],
    ['collecteur, sa campagne en cours', ['collecteur'], true, 'en_cours', ['terminee']],
    ['collecteur, sa campagne terminée', ['collecteur'], true, 'terminee', []],
    ['administrateur, campagne terminée', ['administrateur'], false, 'terminee', ['en_cours']],
    ['administrateur, campagne préparée', ['administrateur'], false, 'preparee', []],
    ['administrateur, campagne en cours', ['administrateur'], false, 'en_cours', []],
    ['administrateur, campagne validée', ['administrateur'], false, 'validee', []],
  ])('transitionsPossibles pour %s', async (_nom, roles, sienne, statut, attendu) => {
    const { app, cookie, compte } = await session(roles);
    const r = await route();
    const autre = await creerCompte(['collecteur']);
    const c = await campagne(sienne ? compte._id : autre._id, r, { statut });
    const res = await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', cookie);
    expect(res.body.transitionsPossibles).toEqual(attendu);
  });
});

describe('PATCH /campaigns/:id', () => {
  const patch = (app: ReturnType<typeof nouvelleApp>, cookie: string, id: unknown, c: unknown) =>
    request(app).patch(`/api/v1/campaigns/${id}`).set('Cookie', cookie).send(c as object);

  it('tant que la campagne est préparée, tous les champs sont modifiables', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r1 = await route('RN-un');
    const r2 = await route('RN-deux', { pkFin: 5, troncons: [{ pkDebut: 0, pkFin: 5, vitesseLimite: 70 }] });
    const a = await creerCompte(['collecteur']);
    const b = await creerCompte(['collecteur']);
    const c = await campagne(a._id, r1, { vehicule: 'ancien' });
    const res = await patch(app, cookie, c._id, { route: String(r2._id), sens: 'retour', date: '2027-01-05', vehicule: 'Nouveau', pasPhotoKm: 0.5, collecteur: String(b._id) });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      routeNom: 'RN-deux',
      sens: 'retour',
      date: '2027-01-05T00:00:00.000Z',
      vehicule: 'Nouveau',
      pasPhotoKm: 0.5,
      collecteur: { id: String(b._id) },
      photosAttendues: 11, // 5 / 0,5 = 10, plus 1
      statut: 'preparee',
    });
  });

  it('modifie les PK, et reprend toute la route quand la route change', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r1 = await route('RN-un');
    const r2 = await route('RN-deux', { pkFin: 5 });
    const col = await creerCompte(['collecteur']);
    const c = await campagne(col._id, r1); // sans PK, comme les campagnes d'avant ces champs
    expect((await patch(app, cookie, c._id, { pkDebut: 6 })).body).toMatchObject({ pkDebut: 6, pkFin: 12.4 });
    expect((await patch(app, cookie, c._id, { pkFin: 4 })).status).toBe(400);
    expect((await patch(app, cookie, c._id, { route: String(r2._id) })).body).toMatchObject({ pkDebut: 0, pkFin: 5 });
  });

  it('redécoupe les segments quand les PK changent, pas quand un autre champ change (US-110)', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const id = (await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(r, col))).body.id as string;
    const premier = async () => (await Segment.findOne({ campagne: id, numero: 0 }).lean())!;
    const avant = await premier();
    await patch(app, cookie, id, { vehicule: 'Autre', sens: 'retour' });
    expect((await premier())._id).toEqual(avant._id);
    await patch(app, cookie, id, { pkDebut: 10 });
    expect(await Segment.countDocuments({ campagne: id })).toBe(24);
    expect(await premier()).toMatchObject({ pkDebut: 10, pkFin: 10.1 });
  });

  it('changer de collecteur retire la campagne de l’appli de l’ancien et l’ajoute dans celle du nouveau', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const ancien = await session(['collecteur']);
    const nouveau = await session(['collecteur']);
    const c = await campagne(ancien.compte._id, r);
    const liste = async (s: { cookie: string }) => (await request(app).get('/api/v1/campaigns').set('Cookie', s.cookie)).body.length;
    expect(await liste(ancien)).toBe(1);
    expect(await liste(nouveau)).toBe(0);

    expect((await patch(app, cookie, c._id, { collecteur: String(nouveau.compte._id) })).status).toBe(200);
    expect(await liste(ancien)).toBe(0);
    expect(await liste(nouveau)).toBe(1);
    expect((await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', ancien.cookie)).status).toBe(404);
    expect((await request(app).get(`/api/v1/campaigns/${c._id}`).set('Cookie', nouveau.cookie)).status).toBe(200);
  });

  it('une fois la collecte démarrée, seul le véhicule change : 409 pour le reste, rien ne bouge', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const autre = await creerCompte(['collecteur']);
    for (const statut of ['en_cours', 'terminee', 'validee'] as const) {
      const c = await campagne(col._id, r, { statut, vehicule: 'avant' });
      for (const refuse of [{ sens: 'retour' }, { pkDebut: 1 }, { pasPhotoKm: 0.5 }, { date: '2027-01-01' }, { route: String(r._id) }, { collecteur: String(autre._id) }, { vehicule: 'x', sens: 'retour' }]) {
        const res = await patch(app, cookie, c._id, refuse);
        expect(res.status, `${statut} ${JSON.stringify(refuse)}`).toBe(409);
        expect(res.body.code).toBe('campagne_demarree');
      }
      const apres = await Campaign.findById(c._id).lean();
      expect(apres).toMatchObject({ sens: 'aller', vehicule: 'avant', statut });
      expect(String(apres?.collecteur)).toBe(String(col._id));

      const ok = await patch(app, cookie, c._id, { vehicule: 'Camionnette' });
      expect(ok.status, statut).toBe(200);
      expect(ok.body.vehicule).toBe('Camionnette');
    }
  });

  it('refuse un collecteur invalide, une route inexistante, un pas hors limites, un corps vide : 400', async () => {
    const { app, cookie } = await session(['administrateur']);
    const r = await route();
    const col = await creerCompte(['collecteur']);
    const c = await campagne(col._id, r);
    const inactif = await creerCompte(['collecteur'], { actif: false });
    expect((await patch(app, cookie, c._id, { collecteur: String(inactif._id) })).status).toBe(400);
    expect((await patch(app, cookie, c._id, { collecteur: String((await creerCompte(['consultant']))._id) })).status).toBe(400);
    expect((await patch(app, cookie, c._id, { route: String(new mongoose.Types.ObjectId()) })).status).toBe(400);
    expect((await patch(app, cookie, c._id, { pasPhotoKm: 2 })).status).toBe(400);
    expect((await patch(app, cookie, c._id, { statut: 'terminee' })).status).toBe(400);
    expect((await patch(app, cookie, c._id, {})).status).toBe(400);
    expect(String((await Campaign.findById(c._id).lean())?.collecteur)).toBe(String(col._id));
  });

  it('404 pour une campagne inconnue ; 403 pour un collecteur', async () => {
    const { app, cookie } = await session(['administrateur']);
    expect((await patch(app, cookie, new mongoose.Types.ObjectId(), { vehicule: 'x' })).status).toBe(404);
    expect((await patch(app, cookie, 'pas-un-id', { vehicule: 'x' })).status).toBe(404);
    const col = await session(['collecteur']);
    const c = await campagne(col.compte._id, await route());
    expect((await patch(col.app, col.cookie, c._id, { vehicule: 'x' })).status).toBe(403);
  });
});

describe('PATCH /campaigns/:id/statut : chaque transition, par rôle', () => {
  const patchStatut = (app: ReturnType<typeof nouvelleApp>, cookie: string, id: unknown, statut: unknown) =>
    request(app).patch(`/api/v1/campaigns/${id}/statut`).set('Cookie', cookie).send({ statut });

  const PERMISES: Record<string, string[]> = {
    collecteur: ['preparee>en_cours', 'en_cours>terminee'],
    administrateur: ['terminee>en_cours'],
  };

  for (const profil of ['collecteur', 'administrateur'] as const) {
    it(`${profil} : les ${PERMISES[profil]!.length} transitions permises passent (200), toutes les autres sont refusées (409, avec les possibles)`, async () => {
      const { app, cookie, compte } = await session([profil]);
      const r = await route();
      const autre = await creerCompte(['collecteur']);
      for (const de of STATUTS_CAMPAGNE) {
        for (const vers of STATUTS_CAMPAGNE) {
          const c = await campagne(profil === 'collecteur' ? compte._id : autre._id, r, { statut: de });
          const res = await patchStatut(app, cookie, c._id, vers);
          const permise = PERMISES[profil]!.includes(`${de}>${vers}`);
          expect(res.status, `${profil} : ${de} → ${vers}`).toBe(permise ? 200 : 409);
          expect((await Campaign.findById(c._id).lean())?.statut, `${profil} : ${de} → ${vers}`).toBe(permise ? vers : de);
          if (!permise) {
            expect(res.body.code).toBe('transition_interdite');
            expect(res.body.details).toMatchObject({ de, vers });
            expect(Array.isArray(res.body.details.possibles)).toBe(true);
            expect(res.body.details.possibles).not.toContain(vers);
          }
        }
      }
    });
  }

  it('un collecteur ne peut pas changer le statut de la campagne d’un autre (404), ni valideur/consultant (403)', async () => {
    const col = await session(['collecteur']);
    const autre = await creerCompte(['collecteur']);
    const c = await campagne(autre._id, await route());
    expect((await patchStatut(col.app, col.cookie, c._id, 'en_cours')).status).toBe(404);
    for (const role of ['valideur', 'consultant'] as const) {
      const s = await session([role]);
      expect((await patchStatut(s.app, s.cookie, c._id, 'en_cours')).status).toBe(403);
    }
    expect((await Campaign.findById(c._id).lean())?.statut).toBe('preparee');
  });

  it('personne ne passe à validee pour l’instant, pas même l’administrateur depuis terminee', async () => {
    const adm = await session(['administrateur', 'collecteur']);
    const c = await campagne(adm.compte._id, await route(), { statut: 'terminee' });
    const res = await patchStatut(adm.app, adm.cookie, c._id, 'validee');
    expect(res.status).toBe(409);
    expect(res.body.details.possibles).toEqual(['en_cours']);
  });

  it('l’administrateur rouvre une collecte terminée : le collecteur la retrouve dans son appli, en cours', async () => {
    const adm = await session(['administrateur']);
    const col = await session(['collecteur']);
    const c = await campagne(col.compte._id, await route(), { statut: 'terminee' });
    const liste = async () => (await request(col.app).get('/api/v1/campaigns').set('Cookie', col.cookie)).body.length;
    expect(await liste()).toBe(0);
    expect((await patchStatut(adm.app, adm.cookie, c._id, 'en_cours')).status).toBe(200);
    expect(await liste()).toBe(1);
    expect((await patchStatut(col.app, col.cookie, c._id, 'terminee')).status).toBe(200);
  });
});

describe('DELETE /campaigns/:id', () => {
  const supprimer = (app: ReturnType<typeof nouvelleApp>, cookie: string, id: unknown) =>
    request(app).delete(`/api/v1/campaigns/${id}`).set('Cookie', cookie);

  it('supprime une campagne préparée sans photo, et ses segments : 204', async () => {
    const { app, cookie } = await session(['administrateur']);
    const col = await creerCompte(['collecteur']);
    const id = (await request(app).post('/api/v1/campaigns').set('Cookie', cookie).send(corps(await route(), col))).body.id as string;
    expect(await Segment.countDocuments()).toBe(124);
    expect((await supprimer(app, cookie, id)).status).toBe(204);
    expect(await Campaign.countDocuments()).toBe(0);
    expect(await Segment.countDocuments()).toBe(0);
  });

  it('refuse après le démarrage (409), même sans photo', async () => {
    const { app, cookie } = await session(['administrateur']);
    const col = await creerCompte(['collecteur']);
    const r = await route();
    for (const statut of ['en_cours', 'terminee', 'validee'] as const) {
      const c = await campagne(col._id, r, { statut });
      const res = await supprimer(app, cookie, c._id);
      expect(res.status, statut).toBe(409);
      expect(res.body.code).toBe('campagne_non_supprimable');
    }
    expect(await Campaign.countDocuments()).toBe(3);
  });

  it('refuse une campagne préparée qui a déjà des photos (409)', async () => {
    const { app, cookie } = await session(['administrateur']);
    const col = await creerCompte(['collecteur']);
    const c = await campagne(col._id, await route());
    await photo(c, 1);
    const res = await supprimer(app, cookie, c._id);
    expect(res.status).toBe(409);
    expect(res.body.details).toEqual({ photos: 1 });
    expect(await Campaign.countDocuments()).toBe(1);
  });

  it('404 pour une campagne inconnue ; 403 pour un collecteur', async () => {
    const { app, cookie } = await session(['administrateur']);
    expect((await supprimer(app, cookie, new mongoose.Types.ObjectId())).status).toBe(404);
    expect((await supprimer(app, cookie, 'pas-un-id')).status).toBe(404);
    const col = await session(['collecteur']);
    const c = await campagne(col.compte._id, await route());
    expect((await supprimer(col.app, col.cookie, c._id)).status).toBe(403);
    expect(await Campaign.countDocuments()).toBe(1);
  });
});
