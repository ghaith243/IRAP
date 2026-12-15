import { describe, expect, it } from 'vitest';
import { arrondiPk, couperAuPk, verifierTroncons, type Troncon } from './troncons';

const t = (pkDebut: number, pkFin: number, vitesseLimite = 90): Troncon => ({
  pkDebut,
  pkFin,
  vitesseLimite,
  pietonsAttendus: false,
  cyclistesAttendus: false,
});

describe('verifierTroncons', () => {
  it('ne trouve rien à redire à des tronçons contigus qui couvrent la route', () => {
    expect(verifierTroncons(0, 10.4, [t(0, 5), t(5, 10.4, 50)])).toEqual([]);
    expect(verifierTroncons(452.1, 476.7, [t(452.1, 476.7)])).toEqual([]);
  });

  it('accepte les tronçons donnés dans le désordre', () => {
    expect(verifierTroncons(0, 10, [t(5, 10), t(0, 5)])).toEqual([]);
  });

  it('signale un premier tronçon qui ne commence pas au PK de début', () => {
    expect(verifierTroncons(0, 10, [t(1, 10)])).toEqual(['Le premier tronçon commence au PK 1 au lieu du PK de début de la route (0)']);
  });

  it('signale un dernier tronçon qui ne finit pas au PK de fin', () => {
    expect(verifierTroncons(0, 10, [t(0, 9.5)])).toEqual(['Le dernier tronçon finit au PK 9,5 au lieu du PK de fin de la route (10)']);
  });

  it('signale un tronçon qui dépasse la fin de la route', () => {
    expect(verifierTroncons(0, 10, [t(0, 10.5)])).toEqual(['Le dernier tronçon finit au PK 10,5 au lieu du PK de fin de la route (10)']);
  });

  it('signale un trou en donnant ses PK', () => {
    expect(verifierTroncons(0, 10, [t(0, 4), t(5, 10)])).toEqual(['Trou entre le PK 4 et le PK 5']);
  });

  it('signale un chevauchement en donnant ses PK', () => {
    expect(verifierTroncons(0, 10, [t(0, 6), t(5, 10)])).toEqual(['Chevauchement entre le PK 5 et le PK 6']);
  });

  it('signale un tronçon entièrement contenu dans un autre comme un chevauchement', () => {
    expect(verifierTroncons(0, 10, [t(0, 10), t(2, 3)])).toEqual(['Chevauchement entre le PK 2 et le PK 3']);
  });

  it('signale chaque problème, sans doublon, quand il y en a plusieurs', () => {
    const p = verifierTroncons(0, 10, [t(1, 3), t(2, 4), t(6, 9)]);
    expect(p).toEqual([
      'Le premier tronçon commence au PK 1 au lieu du PK de début de la route (0)',
      'Chevauchement entre le PK 2 et le PK 3',
      'Trou entre le PK 4 et le PK 6',
      'Le dernier tronçon finit au PK 9 au lieu du PK de fin de la route (10)',
    ]);
  });

  it('refuse un tronçon dont le PK de fin n’est pas supérieur à son PK de début', () => {
    expect(verifierTroncons(0, 10, [t(0, 5), t(5, 5), t(5, 10)])).toEqual([
      'Tronçon du PK 5 au PK 5 : le PK de fin doit être supérieur au PK de début',
    ]);
    expect(verifierTroncons(0, 10, [t(0, 5), t(7, 5), t(5, 10)])).toEqual([
      'Tronçon du PK 7 au PK 5 : le PK de fin doit être supérieur au PK de début',
    ]);
  });

  it('refuse une route dont le PK de fin n’est pas supérieur au PK de début', () => {
    expect(verifierTroncons(10, 10, [t(10, 10)])).toEqual(['Le PK de fin de la route doit être supérieur à son PK de début']);
    expect(verifierTroncons(10, 5, [])).toEqual(['Le PK de fin de la route doit être supérieur à son PK de début']);
  });

  it('refuse une vitesse hors de 10 à 130 km/h, et accepte les bornes', () => {
    expect(verifierTroncons(0, 10, [t(0, 10, 9)])).toEqual(['Tronçon du PK 0 au PK 10 : la vitesse limite doit être comprise entre 10 et 130 km/h']);
    expect(verifierTroncons(0, 10, [t(0, 10, 131)])).toHaveLength(1);
    expect(verifierTroncons(0, 10, [t(0, 10, Number.NaN)])).toHaveLength(1);
    expect(verifierTroncons(0, 10, [t(0, 5, 10), t(5, 10, 130)])).toEqual([]);
  });

  it('compare au mètre près : un écart de moins d’un demi-mètre n’est pas un trou', () => {
    expect(verifierTroncons(0, 10, [t(0, 4.0004), t(4.0001, 10)])).toEqual([]);
    expect(verifierTroncons(0.1 + 0.2, 10, [t(0.3, 10)])).toEqual([]);
  });

  it('voit un trou d’un mètre', () => {
    expect(verifierTroncons(0, 10, [t(0, 4), t(4.001, 10)])).toEqual(['Trou entre le PK 4 et le PK 4,001']);
  });

  it('demande des tronçons quand il n’y en a aucun', () => {
    expect(verifierTroncons(0, 10.4, [])).toEqual(['Aucun tronçon : la route doit être couverte du PK 0 au PK 10,4']);
  });
});

describe('couperAuPk', () => {
  it('divise le tronçon en deux moitiés contiguës qui gardent ses attributs', () => {
    const r = couperAuPk([{ ...t(0, 10.4), pietonsAttendus: true }], 5);
    expect(r).toEqual({
      troncons: [
        { ...t(0, 5), pietonsAttendus: true },
        { ...t(5, 10.4), pietonsAttendus: true },
      ],
    });
  });

  it('coupe le bon tronçon parmi plusieurs et laisse les autres', () => {
    const r = couperAuPk([t(0, 5, 50), t(5, 10, 70), t(10, 20, 90)], 15) as { troncons: Troncon[] };
    expect(r.troncons.map((x) => [x.pkDebut, x.pkFin, x.vitesseLimite])).toEqual([[0, 5, 50], [5, 10, 70], [10, 15, 90], [15, 20, 90]]);
    expect(verifierTroncons(0, 20, r.troncons)).toEqual([]);
  });

  it('refuse de couper sur une limite existante, aux extrémités ou hors des tronçons', () => {
    expect(couperAuPk([t(0, 5), t(5, 10)], 5)).toEqual({ erreur: 'Le PK 5 est déjà une limite entre deux tronçons' });
    expect(couperAuPk([t(0, 10)], 0)).toEqual({ erreur: 'Le PK 0 est déjà une limite entre deux tronçons' });
    expect(couperAuPk([t(0, 4), t(6, 10)], 5)).toEqual({ erreur: 'Aucun tronçon ne contient le PK 5 : coupez à l\'intérieur d\'un tronçon' });
    expect(couperAuPk([], 5)).toHaveProperty('erreur');
    expect(couperAuPk([t(0, 10)], Number.NaN)).toEqual({ erreur: 'Indiquez un PK' });
  });

  it('arrondit le PK au mètre', () => {
    const r = couperAuPk([t(0, 10)], 5.0004) as { troncons: Troncon[] };
    expect(r.troncons.map((x) => x.pkFin)).toEqual([5, 10]);
  });
});

describe('arrondiPk', () => {
  it('arrondit à 0,001', () => {
    expect(arrondiPk(0.1 + 0.2)).toBe(0.3);
    expect(arrondiPk(12.3456)).toBe(12.346);
  });
});
