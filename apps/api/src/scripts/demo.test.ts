import { CODES_ATTRIBUTS, PARAMETRES_DEFAUT, verifierTroncons } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { longueurKm } from '../geo/pk';
import { Campaign, Parametre, Route, Segment, User } from '../models';
import { construireDemo } from './demo';

const demo = construireDemo('admin@irap.local');

describe('données de démonstration', () => {
  it('crée un compte par rôle', () => {
    const roles = demo.utilisateurs.flatMap((u) => u.roles).sort();
    expect(roles).toEqual(['administrateur', 'collecteur', 'consultant', 'valideur']);
  });

  it('trace une route de 25 km découpée en 250 segments de 8 attributs', () => {
    expect(longueurKm(demo.route.trace)).toBeCloseTo(25, 1);
    expect(demo.segments).toHaveLength(250);
    expect(demo.segments[0]!.attributs.map((a) => a.nom)).toEqual(CODES_ATTRIBUTS);
  });

  it('a un tronçon unique de 90 km/h qui couvre toute la route, sans piétons ni cyclistes attendus', () => {
    expect(demo.route.troncons).toEqual([
      { pkDebut: demo.route.pkDebut, pkFin: demo.route.pkFin, vitesseLimite: 90, pietonsAttendus: false, cyclistesAttendus: false },
    ]);
    expect(verifierTroncons(demo.route.pkDebut, demo.route.pkFin, demo.route.troncons)).toEqual([]);
  });

  it('reprend tous les paramètres par défaut', () => {
    expect(demo.parametres.map((p) => p.cle)).toEqual(Object.keys(PARAMETRES_DEFAUT));
  });
});

// Les documents passent la validation Mongoose (sans base : validate() ne lit pas MongoDB).
describe('validation des modèles', () => {
  const idFactice = '507f1f77bcf86cd799439011';

  it('accepte les documents de démonstration', async () => {
    await expect(new User({ ...demo.utilisateurs[0], motDePasseHache: 'x' }).validate()).resolves.toBeUndefined();
    await expect(new Route(demo.route).validate()).resolves.toBeUndefined();
    await expect(
      new Campaign({ ...demo.campagne, route: idFactice, collecteur: idFactice }).validate(),
    ).resolves.toBeUndefined();
    await expect(new Segment({ ...demo.segments[0], campagne: idFactice }).validate()).resolves.toBeUndefined();
    await expect(new Parametre(demo.parametres[0]).validate()).resolves.toBeUndefined();
  });

  it('refuse une route dont le PK de fin précède le PK de début', async () => {
    await expect(new Route({ ...demo.route, pkDebut: 30 }).validate()).rejects.toThrow(/PK de fin/);
  });

  it('refuse une valeur d’attribut hors liste', async () => {
    const segment = new Segment({
      ...demo.segments[0],
      campagne: idFactice,
      attributs: [{ nom: 'glissiere', valeurIA: 'cassee', confiance: 0.9 }],
    });
    await expect(segment.validate()).rejects.toThrow(/hors liste/);
  });

  it('accepte une valeur d’attribut autorisée', async () => {
    const segment = new Segment({
      ...demo.segments[0],
      campagne: idFactice,
      attributs: [{ nom: 'glissiere', valeurIA: 'presente', confiance: 0.9, valeurFinale: 'absente', origine: 'corrigee' }],
    });
    await expect(segment.validate()).resolves.toBeUndefined();
  });

  it('refuse un utilisateur sans rôle', async () => {
    await expect(new User({ nom: 'A', email: 'a@b.c', motDePasseHache: 'x', roles: [] }).validate()).rejects.toThrow(
      /Au moins un rôle/,
    );
  });
});
