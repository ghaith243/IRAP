import { describe, expect, it } from 'vitest';
import { chercherRoute, controlerAccident, lireDate } from './controle';

const RN1 = { id: 'r1', nom: 'RN1 (démo)', pkDebut: 0, pkFin: 25 };
const bon = { date: '31/01/2025', route: 'RN1 (démo)', pk: '12,4', gravite: 'deces', usager: 'pieton' };
const champs = (extra: Partial<typeof bon>, route: typeof RN1 | undefined = RN1) => {
  const r = controlerAccident({ ...bon, ...extra }, route, '2026-12-20');
  return 'champs' in r ? r.champs : null;
};

describe('lireDate', () => {
  it('accepte les deux écritures et refuse un jour qui n’existe pas', () => {
    expect(lireDate('2025-01-31')).toBe('2025-01-31');
    expect(lireDate('1/2/2025')).toBe('2025-02-01');
    expect(lireDate('29/02/2024')).toBe('2024-02-29');
    for (const t of ['29/02/2025', '31/02/2025', '2025-13-01', '12-03-2025', 'hier', '']) expect(lireDate(t), t).toBeNull();
  });
});

describe('controlerAccident', () => {
  it('accepte les codes et les libellés, la virgule et le point', () => {
    expect(controlerAccident(bon, RN1, '2026-12-20')).toEqual({ accident: { route: 'r1', date: '2025-01-31', pk: 12.4, gravite: 'deces', usager: 'pieton' } });
    expect(controlerAccident({ ...bon, pk: '12.4', gravite: 'Blessure grave', usager: 'VÉHICULE' }, RN1, '2026-12-20')).toMatchObject({
      accident: { gravite: 'blessure_grave', usager: 'vehicule' },
    });
  });

  it('les bornes de la route sont comprises, pas au-delà', () => {
    expect(champs({ pk: '0' })).toBeNull();
    expect(champs({ pk: '25' })).toBeNull();
    expect(champs({ pk: '25,1' })).toEqual({ pk: 'PK 25,1 hors de la route (de 0 à 25)' });
    expect(champs({ pk: '-1' })).toHaveProperty('pk');
  });

  it('accepte aujourd’hui, refuse demain et une année trop ancienne', () => {
    expect(champs({ date: '20/12/2026' })).toBeNull();
    expect(champs({ date: '21/12/2026' })).toEqual({ date: 'la date est dans le futur' });
    expect(champs({ date: '01/01/1926' })).toHaveProperty('date');
  });

  it('donne tous les motifs à la fois', () => {
    const r = controlerAccident({ date: '', route: 'RN9', pk: 'x', gravite: 'mort', usager: '' }, undefined, '2026-12-20');
    expect('champs' in r && Object.keys(r.champs)).toEqual(['date', 'route', 'pk', 'gravite', 'usager']);
  });
});

describe('chercherRoute', () => {
  it('ignore les accents et les majuscules, sans deviner entre deux noms proches', () => {
    expect(chercherRoute([RN1])('rn1 (DEMO)')).toBe(RN1);
    const deux = chercherRoute([RN1, { ...RN1, id: 'r2', nom: 'RN1 (demo)' }]);
    expect(deux('RN1 (démo)')?.id).toBe('r1');
    expect(deux('rn1 (demo)')).toBeUndefined();
  });
});
