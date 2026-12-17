import { describe, expect, it } from 'vitest';
import { STATUTS_CAMPAGNE } from './domaine';
import { erreursEtendue, etendueCampagne, photosAttendues, transitionsPossibles, TRANSITIONS_STATUT } from './campagnes';

describe('photosAttendues', () => {
  it('arrondi supérieur de (pkFin − pkDebut) / pas, plus 1', () => {
    expect(photosAttendues({ pkDebut: 0, pkFin: 10 }, 0.1)).toBe(101);
    expect(photosAttendues({ pkDebut: 0, pkFin: 12.4 }, 0.1)).toBe(125);
    expect(photosAttendues({ pkDebut: 452.1, pkFin: 476.7 }, 0.1)).toBe(247);
    expect(photosAttendues({ pkDebut: 0, pkFin: 10 }, 0.3)).toBe(35); // 33,33… → 34, plus 1
    expect(photosAttendues({ pkDebut: 5, pkFin: 6 }, 1)).toBe(2);
    expect(photosAttendues({ pkDebut: 0, pkFin: 10 }, 0.01)).toBe(1001);
  });

  it('ne compte pas une photo de trop à cause de la virgule flottante (0,07 / 0,01 = 7,000000000000001)', () => {
    expect(0.07 / 0.01).toBeGreaterThan(7);
    expect(photosAttendues({ pkDebut: 0, pkFin: 0.07 }, 0.01)).toBe(8);
    expect(photosAttendues({ pkDebut: 0, pkFin: 0.28 }, 0.01)).toBe(29);
    expect(photosAttendues({ pkDebut: 0, pkFin: 10.4 }, 0.1)).toBe(105);
    expect(photosAttendues({ pkDebut: 0, pkFin: 0.7 }, 0.1)).toBe(8);
  });
});

describe('étendue d’une campagne', () => {
  const route = { pkDebut: 452.1, pkFin: 476.7 };

  it('couvre toute la route sans PK précisés, sinon la partie demandée', () => {
    expect(etendueCampagne({}, route)).toEqual(route);
    expect(etendueCampagne({ pkDebut: null, pkFin: null }, route)).toEqual(route);
    expect(etendueCampagne({ pkDebut: 455, pkFin: 458 }, route)).toEqual({ pkDebut: 455, pkFin: 458 });
    expect(etendueCampagne({ pkDebut: 0 }, { pkDebut: 0, pkFin: 5 })).toEqual({ pkDebut: 0, pkFin: 5 });
  });

  it('refuse des PK hors de la route ou inversés', () => {
    expect(erreursEtendue(route, route)).toBeNull();
    expect(erreursEtendue({ pkDebut: 455, pkFin: 458 }, route)).toBeNull();
    expect(erreursEtendue({ pkDebut: 0, pkFin: 458 }, route)).toHaveProperty('pkDebut');
    expect(erreursEtendue({ pkDebut: 455, pkFin: 480 }, route)).toHaveProperty('pkFin');
    expect(erreursEtendue({ pkDebut: 458, pkFin: 455 }, route)).toHaveProperty('pkFin');
    expect(erreursEtendue({ pkDebut: 455, pkFin: 455 }, route)).toHaveProperty('pkFin');
  });
});

describe('transitionsPossibles', () => {
  const collecteur = { roles: ['collecteur' as const], estSonCollecteur: true };
  const autreCollecteur = { roles: ['collecteur' as const], estSonCollecteur: false };
  const admin = { roles: ['administrateur' as const], estSonCollecteur: false };

  it('collecteur (ses campagnes) : preparee → en_cours, en_cours → terminee', () => {
    expect(transitionsPossibles('preparee', collecteur)).toEqual(['en_cours']);
    expect(transitionsPossibles('en_cours', collecteur)).toEqual(['terminee']);
    expect(transitionsPossibles('terminee', collecteur)).toEqual([]);
    expect(transitionsPossibles('validee', collecteur)).toEqual([]);
  });

  it('un collecteur ne change pas le statut de la campagne d’un autre', () => {
    for (const s of STATUTS_CAMPAGNE) expect(transitionsPossibles(s, autreCollecteur)).toEqual([]);
  });

  it('administrateur : seulement terminee → en_cours (rouvrir)', () => {
    expect(transitionsPossibles('terminee', admin)).toEqual(['en_cours']);
    expect(transitionsPossibles('preparee', admin)).toEqual([]);
    expect(transitionsPossibles('en_cours', admin)).toEqual([]);
    expect(transitionsPossibles('validee', admin)).toEqual([]);
  });

  it('les rôles se cumulent : un administrateur collecteur de la campagne a les deux séries', () => {
    const double = { roles: ['administrateur' as const, 'collecteur' as const], estSonCollecteur: true };
    expect(transitionsPossibles('preparee', double)).toEqual(['en_cours']);
    expect(transitionsPossibles('terminee', double)).toEqual(['en_cours']);
    expect(transitionsPossibles('terminee', { ...double, estSonCollecteur: false })).toEqual(['en_cours']);
    expect(transitionsPossibles('preparee', { ...double, estSonCollecteur: false })).toEqual([]);
  });

  it('valideur et consultant : rien', () => {
    for (const s of STATUTS_CAMPAGNE) expect(transitionsPossibles(s, { roles: ['valideur', 'consultant'], estSonCollecteur: true })).toEqual([]);
  });

  it('personne ne peut passer à validee pour l’instant', () => {
    expect(TRANSITIONS_STATUT.some((t) => t.vers === 'validee')).toBe(false);
  });
});
