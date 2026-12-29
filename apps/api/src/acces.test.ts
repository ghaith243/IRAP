/**
 * Règle d'accès (docs/acces.md) : chaque route de l'API est réservée aux rôles qui en ont besoin.
 *
 * Ce fichier est le seul endroit où les accès sont vérifiés route par route. Pour CHAQUE route de l'API,
 * le tableau ACCES donne (méthode, chemin, rôles autorisés) et le test vérifie :
 *   - 401 sans connexion ;
 *   - 403 pour chacun des rôles non autorisés (un compte qui n'a que ce rôle) ;
 *   - 403 mot_de_passe_a_changer tant que le mot de passe temporaire n'est pas remplacé ;
 *   - un succès avec chacun des rôles autorisés.
 * Un second test compare le tableau aux routes réellement enregistrées : une route oubliée fait échouer la CI.
 *
 * Chaque story qui ajoute une route ajoute sa ligne ici (voir CONTRIBUTING.md).
 */
import { ATTRIBUTS, CODES_ATTRIBUTS, longueurTraceKm, type Role } from '@irap/shared';
import mongoose from 'mongoose';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Accident, Campaign, ImageEntrainement, Photo, Route, Segment, Trafic } from './models';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from './test/base-memoire';
import { JPEG, MOT_DE_PASSE, PHOTOS_DIR_TEST, TOUS_LES_ROLES, connecterAvec, creerCompte, metadonneesPhoto, nouvelleApp, ouvrirSession } from './test/aides';
import { listerRoutes } from './test/liste-routes';

/** 'public' : sans connexion. 'connecte' : tout utilisateur connecté. Sinon : les rôles autorisés (au moins un suffit). */
type Acces = 'public' | 'connecte' | readonly Role[];

interface Contexte {
  /** Identifiant d'un compte existant, pour les chemins en /users/:id. */
  idCompte: string;
  /** Identifiant d'une route existante (sans campagne, de PK 0 à 1), pour les chemins en /routes/:id. */
  idRoute: string;
  /** Identifiant d'une campagne préparée, pour les chemins en /campaigns/:id (celle du compte connecté s'il est collecteur). */
  idCampagne: string;
  /** Une campagne sur laquelle le compte connecté peut changer le statut vers en_cours : la sienne (préparée) s'il est collecteur, sinon une campagne terminée (l'administrateur la rouvre). */
  idCampagneStatut: string;
  /** Une campagne en cours, confiée au compte connecté s'il est collecteur : elle peut recevoir des photos. */
  idCampagneEnCours: string;
  /** Une photo de cette campagne, avec son fichier. */
  idPhoto: string;
  /** Un segment de cette campagne, et sa version. */
  idSegment: string;
  /** Une image d'entraînement à annoter, avec son fichier. */
  idImage: string;
  /** Un accident enregistré. */
  idAccident: string;
  /** Une mesure de TMJA enregistrée. */
  idTrafic: string;
  versionSegment: string;
  /** Un compte collecteur actif, pour créer une campagne. */
  idCollecteur: string;
}

interface LigneAcces {
  methode: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Chemin tel qu'enregistré dans Express (paramètres en :nom), sans /api/v1. */
  chemin: string;
  acces: Acces;
  /** Chemin réellement appelé, si la route a des paramètres. */
  appel?: (c: Contexte) => string;
  corps?: (c: Contexte) => unknown;
  /** Envoie une photo en multipart (US-109) au lieu d'un corps JSON. */
  photo?: (c: Contexte) => string;
  /** Statut d'un appel réussi (200 par défaut). */
  succes?: number;
}

const ADMIN: readonly Role[] = ['administrateur'];
let compteurEmail = 0;
let compteurRoute = 0;
/** Un tracé d'environ 1 km vers le nord, cohérent avec des PK de 0 à sa longueur. */
const TRACE = { type: 'LineString' as const, coordinates: [[10.5, 33.3], [10.5, 33.308993]] as [number, number][] };
const LONGUEUR_TRACE_KM = Math.round(longueurTraceKm(TRACE.coordinates) * 1000) / 1000;

/** À COMPLÉTER à chaque nouvelle route de l'API. */
const ACCES: LigneAcces[] = [
  { methode: 'GET', chemin: '/health', acces: 'public' },
  { methode: 'POST', chemin: '/auth/login', acces: 'public', corps: () => ({ email: 'inconnu@irap.local', motDePasse: 'x' }), succes: 401 },
  { methode: 'POST', chemin: '/auth/logout', acces: 'public', succes: 204 },
  { methode: 'GET', chemin: '/auth/me', acces: 'connecte' },
  {
    methode: 'PATCH',
    chemin: '/auth/mot-de-passe',
    acces: 'connecte',
    corps: () => ({ ancien: MOT_DE_PASSE, nouveau: 'un-nouveau-mot-de-passe' }),
  },
  // Routes (US-103) et tronçons (US-104) : lecture pour tout utilisateur connecté, écriture pour l'administrateur.
  { methode: 'GET', chemin: '/routes', acces: 'connecte' },
  { methode: 'GET', chemin: '/routes/:id', acces: 'connecte', appel: (c) => `/routes/${c.idRoute}` },
  { methode: 'GET', chemin: '/routes/:id/sections', acces: ['administrateur', 'consultant'], appel: (c) => `/routes/${c.idRoute}/sections` },
  {
    methode: 'POST',
    chemin: '/routes',
    acces: ADMIN,
    corps: () => ({ nom: `Route ${++compteurRoute}`, classe: 'RN', pkDebut: 0, pkFin: LONGUEUR_TRACE_KM, trace: TRACE }),
    succes: 201,
  },
  { methode: 'PATCH', chemin: '/routes/:id', acces: ADMIN, appel: (c) => `/routes/${c.idRoute}`, corps: () => ({ nom: 'Route renommée' }) },
  { methode: 'DELETE', chemin: '/routes/:id', acces: ADMIN, appel: (c) => `/routes/${c.idRoute}`, succes: 204 },
  {
    methode: 'PUT',
    chemin: '/routes/:id/troncons',
    acces: ADMIN,
    appel: (c) => `/routes/${c.idRoute}/troncons`,
    corps: () => ({ troncons: [{ pkDebut: 0, pkFin: 1, vitesseLimite: 90 }] }),
  },
  // Campagnes (US-105, US-106, US-111) : le collecteur voit les siennes, les autres rôles toutes, l'administrateur les gère ;
  // le statut change selon TRANSITIONS_STATUT (collecteur sur ses campagnes, administrateur pour rouvrir).
  { methode: 'GET', chemin: '/campaigns', acces: 'connecte' },
  { methode: 'GET', chemin: '/campaigns/:id', acces: 'connecte', appel: (c) => `/campaigns/${c.idCampagne}` },
  {
    methode: 'POST',
    chemin: '/campaigns',
    acces: ADMIN,
    corps: (c) => ({ route: c.idRoute, sens: 'aller', date: '2026-12-20', collecteur: c.idCollecteur }),
    succes: 201,
  },
  { methode: 'PATCH', chemin: '/campaigns/:id', acces: ADMIN, appel: (c) => `/campaigns/${c.idCampagne}`, corps: () => ({ vehicule: 'Camionnette' }) },
  {
    methode: 'PATCH',
    chemin: '/campaigns/:id/statut',
    acces: ['collecteur', 'administrateur'],
    appel: (c) => `/campaigns/${c.idCampagneStatut}/statut`,
    corps: () => ({ statut: 'en_cours' }),
  },
  {
    methode: 'POST',
    chemin: '/campaigns/:id/photos',
    acces: ['collecteur'],
    appel: (c) => `/campaigns/${c.idCampagneEnCours}/photos`,
    photo: (c) => JSON.stringify(metadonneesPhoto(c.idCampagneEnCours)),
    succes: 201,
  },
  { methode: 'GET', chemin: '/campaigns/:id/photos', acces: ['valideur', 'consultant'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/photos` },
  { methode: 'GET', chemin: '/campaigns/:id/progress', acces: ['consultant'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/progress` },
  { methode: 'GET', chemin: '/photos/:id/file', acces: ['valideur', 'consultant'], appel: (c) => `/photos/${c.idPhoto}/file` },
  { methode: 'GET', chemin: '/campaigns/:id/stars', acces: ['consultant'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/stars` },
  { methode: 'GET', chemin: '/campaigns/:id/worst', acces: ['consultant'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/worst` },
  { methode: 'GET', chemin: '/campaigns/:id/stats', acces: ['consultant'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/stats` },
  { methode: 'GET', chemin: '/campaigns/:id/temps', acces: ['consultant'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/temps` },
  { methode: 'POST', chemin: '/campaigns/:id/compute', acces: ADMIN, appel: (c) => `/campaigns/${c.idCampagneEnCours}/compute` },
  // Simulation de contre-mesures (US-308).
  { methode: 'POST', chemin: '/segments/:id/simulate', acces: ['consultant'], appel: (c) => `/segments/${c.idSegment}/simulate`, corps: () => ({ mesures: ['glissiere'] }), succes: 409 },
  // Validation des segments (US-206).
  { methode: 'GET', chemin: '/campaigns/:id/segments', acces: ['valideur'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/segments` },
  // Validation groupée (US-213).
  { methode: 'GET', chemin: '/campaigns/:id/segments/validables', acces: ['valideur'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/segments/validables` },
  { methode: 'POST', chemin: '/campaigns/:id/segments/validate', acces: ['valideur'], appel: (c) => `/campaigns/${c.idCampagneEnCours}/segments/validate`, corps: (c) => ({ segments: [{ id: String(c.idSegment), version: new Date(0).toISOString() }] }) },
  { methode: 'GET', chemin: '/segments/:id', acces: ['valideur', 'consultant'], appel: (c) => `/segments/${c.idSegment}` },
  {
    methode: 'PUT',
    chemin: '/segments/:id/attributes',
    acces: ['valideur'],
    appel: (c) => `/segments/${c.idSegment}/attributes`,
    corps: (c) => ({
      decision: 'valider',
      version: c.versionSegment,
      attributs: Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, ATTRIBUTS[nom].valeurs[0]])),
    }),
  },
  // Annotation des images d'entraînement (IA-201).
  { methode: 'GET', chemin: '/annotation/avancement', acces: ['valideur', 'administrateur'] },
  { methode: 'GET', chemin: '/annotation/export.csv', acces: ADMIN },
  { methode: 'GET', chemin: '/annotation/next', acces: ['valideur'] },
  { methode: 'GET', chemin: '/annotation/images/:id', acces: ['valideur'], appel: (c) => `/annotation/images/${c.idImage}` },
  { methode: 'GET', chemin: '/annotation/images/:id/file', acces: ['valideur'], appel: (c) => `/annotation/images/${c.idImage}/file` },
  {
    methode: 'PUT',
    chemin: '/annotation/images/:id',
    acces: ['valideur'],
    appel: (c) => `/annotation/images/${c.idImage}`,
    corps: () => ({ decision: 'ecarter' }),
  },
  // Accidents (US-401, US-402).
  { methode: 'GET', chemin: '/accidents', acces: ADMIN },
  {
    methode: 'POST',
    chemin: '/accidents',
    acces: ADMIN,
    corps: (c) => ({ route: c.idRoute, date: '2025-01-31', pk: 0.5, gravite: 'deces', usager: 'pieton' }),
    succes: 201,
  },
  { methode: 'POST', chemin: '/accidents/import', acces: ADMIN, corps: () => ({ csv: 'date;route;pk;gravite;usager\n31/01/2025;RN-acces;0,2;deces;pieton' }) },
  { methode: 'DELETE', chemin: '/accidents/:id', acces: ADMIN, appel: (c) => `/accidents/${c.idAccident}`, succes: 204 },
  // TMJA (US-403).
  { methode: 'GET', chemin: '/traffic', acces: ADMIN },
  { methode: 'POST', chemin: '/traffic', acces: ADMIN, corps: (c) => ({ route: c.idRoute, tmja: 6000, annee: 2021 }), succes: 201 },
  { methode: 'DELETE', chemin: '/traffic/:id', acces: ADMIN, appel: (c) => `/traffic/${c.idTrafic}`, succes: 204 },
  // Paramètres du calcul (US-306).
  { methode: 'GET', chemin: '/parameters', acces: ADMIN },
  { methode: 'PATCH', chemin: '/parameters/:key', acces: ADMIN, appel: () => '/parameters/cf.gravite.occupants', corps: () => ({ valeur: 5 }) },
  { methode: 'DELETE', chemin: '/campaigns/:id', acces: ADMIN, appel: (c) => `/campaigns/${c.idCampagne}`, succes: 204 },
  { methode: 'GET', chemin: '/users', acces: ADMIN },
  {
    methode: 'POST',
    chemin: '/users',
    acces: ADMIN,
    corps: () => ({
      nom: 'Nouveau',
      email: `nouveau-${++compteurEmail}@irap.local`,
      roles: ['consultant'],
      motDePasseTemporaire: 'temporaire-1234',
    }),
    succes: 201,
  },
  {
    methode: 'PATCH',
    chemin: '/users/:id',
    acces: ADMIN,
    appel: (c) => `/users/${c.idCompte}`,
    corps: () => ({ nom: 'Nom modifié' }),
  },
];

const cle = (methode: string, chemin: string) => `${methode} ${chemin}`;
const rolesAutorises = (a: Acces): readonly Role[] => (a === 'public' || a === 'connecte' ? TOUS_LES_ROLES : a);
const appeler = (app: ReturnType<typeof nouvelleApp>, l: LigneAcces, c: Contexte, cookie?: string) => {
  const chemin = `/api/v1${l.appel ? l.appel(c) : l.chemin}`;
  let r = request(app)[l.methode.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'](chemin);
  if (cookie) r = r.set('Cookie', cookie);
  if (l.photo) return r.field('metadonnees', l.photo(c)).attach('image', JPEG, 'image.jpg').attach('miniature', JPEG, 'miniature.jpg');
  return l.corps ? r.send(l.corps(c) as object) : r;
};

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

describe('le tableau des accès couvre toutes les routes de l’API', () => {
  it('chaque route enregistrée figure dans le tableau, et chaque ligne du tableau est une vraie route', () => {
    const enregistrees = listerRoutes(nouvelleApp())
      .map((r) => cle(r.methode, r.chemin.replace(/^\/api\/v1/, '')))
      .sort();
    const tableau = ACCES.map((l) => cle(l.methode, l.chemin)).sort();
    expect(tableau).toEqual(enregistrees);
  });
});

describe.each(ACCES)('$methode $chemin', (ligne) => {
  const nom = ligne.acces === 'public' ? 'public' : ligne.acces === 'connecte' ? 'tout utilisateur connecté' : ligne.acces.join(' ou ');

  /** `connecte` : le compte qui fait l'appel ; s'il est collecteur, la campagne est la sienne. */
  async function contexte(connecte?: { _id: mongoose.Types.ObjectId; roles: string[] }): Promise<Contexte> {
    const route = await Route.create({ nom: 'RN-acces', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE });
    const cible = await creerCompte(['consultant']);
    const estCollecteur = connecte?.roles.includes('collecteur') ?? false;
    const idCollecteur = estCollecteur ? connecte!._id : (await creerCompte(['collecteur']))._id;
    // La campagne est sur une autre route : DELETE /routes/:id exige une route sans campagne.
    const autreRoute = await Route.create({ nom: 'RN-acces-campagne', classe: 'RN', pkDebut: 0, pkFin: 1, trace: TRACE });
    const campagne = await Campaign.create({ route: autreRoute._id, sens: 'aller', date: new Date('2026-11-21'), collecteur: idCollecteur });
    const pourStatut = estCollecteur
      ? campagne
      : await Campaign.create({ route: autreRoute._id, sens: 'aller', date: new Date('2026-11-22'), collecteur: idCollecteur, statut: 'terminee' });
    const enCours = await Campaign.create({ route: autreRoute._id, sens: 'aller', date: new Date('2026-11-23'), collecteur: idCollecteur, statut: 'en_cours' });
    const photo = await Photo.create({
      clientId: crypto.randomUUID(),
      campagne: enCours._id,
      fichier: 'acces/photo.jpg',
      position: { type: 'Point', coordinates: [10.5, 33.3] },
      prisLe: new Date('2026-11-23'),
    });
    const segment = await Segment.create({ campagne: enCours._id, numero: 0, pkDebut: 0, pkFin: 0.1, geometrie: TRACE });
    const accident = await Accident.create({ route: autreRoute._id, pk: 0.5, date: new Date('2025-01-30'), gravite: 'deces', usager: 'pieton' });
    const trafic = await Trafic.create({ route: autreRoute._id, tmja: 6000, annee: 2020 });
    const image = await ImageEntrainement.create({ fichier: 'acces_00001.jpg' });
    mkdirSync(path.join(PHOTOS_DIR_TEST, 'entrainement'), { recursive: true });
    writeFileSync(path.join(PHOTOS_DIR_TEST, 'entrainement', 'acces_00001.jpg'), JPEG);
    mkdirSync(path.join(PHOTOS_DIR_TEST, 'acces'), { recursive: true });
    writeFileSync(path.join(PHOTOS_DIR_TEST, 'acces', 'photo.jpg'), JPEG);
    return {
      idPhoto: String(photo._id),
      idSegment: String(segment._id),
      idImage: String(image._id),
      idAccident: String(accident._id),
      idTrafic: String(trafic._id),
      versionSegment: segment.updatedAt.toISOString(),
      idCampagneEnCours: String(enCours._id),
      idCompte: String(cible._id),
      idRoute: String(route._id),
      idCampagne: String(campagne._id),
      idCampagneStatut: String(pourStatut._id),
      idCollecteur: String(idCollecteur),
    };
  }

  if (ligne.acces !== 'public') {
    it(`401 sans connexion (accès : ${nom})`, async () => {
      const res = await appeler(nouvelleApp(), ligne, await contexte());
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('non_connecte');
    });

    it('401 avec un jeton qui n’est pas ou plus valide', async () => {
      const res = await appeler(nouvelleApp(), ligne, await contexte(), 'irap_session=pas-un-jeton');
      expect(res.status).toBe(401);
    });
  }

  if (ligne.acces !== 'public' && ligne.acces !== 'connecte') {
    const autorises = ligne.acces;
    for (const role of TOUS_LES_ROLES.filter((r) => !autorises.includes(r))) {
      it(`403 pour un compte qui n’a que le rôle ${role}`, async () => {
        const app = nouvelleApp();
        const { cookie } = await connecterAvec(app, [role]);
        const res = await appeler(app, ligne, await contexte(), cookie);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('interdit');
      });
    }
    it('403 pour un compte qui cumule tous les rôles sauf les rôles autorisés', async () => {
      const app = nouvelleApp();
      const autres = TOUS_LES_ROLES.filter((r) => !autorises.includes(r));
      const { cookie } = await connecterAvec(app, [...autres]);
      expect((await appeler(app, ligne, await contexte(), cookie)).status).toBe(403);
    });
  }

  if (ligne.acces !== 'public') {
    for (const role of rolesAutorises(ligne.acces)) {
      it(`succès (${ligne.succes ?? 200}) pour un compte qui n’a que le rôle ${role}`, async () => {
        const app = nouvelleApp();
        const { compte, cookie } = await connecterAvec(app, [role]);
        const res = await appeler(app, ligne, await contexte(compte), cookie);
        expect(res.status).toBe(ligne.succes ?? 200);
      });
    }

    const tolereMotDePasseATChanger = ligne.chemin === '/auth/me' || ligne.chemin === '/auth/mot-de-passe';
    it(
      tolereMotDePasseATChanger
        ? 'reste ouverte tant que le mot de passe temporaire n’est pas changé'
        : '403 mot_de_passe_a_changer tant que le mot de passe temporaire n’est pas changé',
      async () => {
        const app = nouvelleApp();
        const { cookie } = await connecterAvec(app, [...rolesAutorises(ligne.acces)], { doitChangerMotDePasse: true });
        const res = await appeler(app, ligne, await contexte(), cookie);
        if (tolereMotDePasseATChanger) {
          expect(res.status).toBe(ligne.succes ?? 200);
        } else {
          expect(res.status).toBe(403);
          expect(res.body.code).toBe('mot_de_passe_a_changer');
        }
      },
    );
  } else {
    it(`${ligne.succes === 401 ? 'répond sans connexion (ici : identifiants inconnus, 401)' : 'répond sans connexion'}`, async () => {
      const res = await appeler(nouvelleApp(), ligne, await contexte());
      expect(res.status).toBe(ligne.succes ?? 200);
    });
  }
});

describe('les rôles se cumulent, mais l’administrateur n’a pas les droits des autres rôles', () => {
  it('un administrateur seul est refusé sur toute route qui ne lui est pas ouverte', async () => {
    const reservees = ACCES.filter((l) => l.acces !== 'public' && l.acces !== 'connecte' && !l.acces.includes('administrateur'));
    const app = nouvelleApp();
    const { cookie } = await connecterAvec(app, ['administrateur']);
    const c: Contexte = {
      idCompte: String((await creerCompte(['consultant']))._id),
      idRoute: String(new mongoose.Types.ObjectId()),
      idCampagne: String(new mongoose.Types.ObjectId()),
      idCampagneStatut: String(new mongoose.Types.ObjectId()),
      idCampagneEnCours: String(new mongoose.Types.ObjectId()),
      idPhoto: String(new mongoose.Types.ObjectId()),
      idSegment: String(new mongoose.Types.ObjectId()),
      idImage: String(new mongoose.Types.ObjectId()),
      idAccident: String(new mongoose.Types.ObjectId()),
      idTrafic: String(new mongoose.Types.ObjectId()),
      versionSegment: new Date().toISOString(),
      idCollecteur: String(new mongoose.Types.ObjectId()),
    };
    for (const l of reservees) expect((await appeler(app, l, c, cookie)).status, cle(l.methode, l.chemin)).toBe(403);
  });

  it('en lui donnant un autre rôle, il obtient les droits de ce rôle', async () => {
    const app = nouvelleApp();
    const compte = await creerCompte(['administrateur', 'consultant']);
    const cookie = await ouvrirSession(app, compte.email);
    expect((await request(app).get('/api/v1/users').set('Cookie', cookie)).status).toBe(200);
    expect(mongoose.connection.readyState).toBe(1);
  });
});
