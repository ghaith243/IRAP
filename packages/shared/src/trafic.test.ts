import { describe, expect, it } from 'vitest';
import { tmjaRetenu, verifierTrafic } from './trafic';

const ROUTE = { pkDebut: 0, pkFin: 25 };

describe('verifierTrafic', () => {
  it('accepte un TMJA de toute la route, avec virgule ou espaces', () => {
    expect(verifierTrafic({ tmja: '6 000', annee: '2019' }, ROUTE, 2026)).toEqual({ trafic: { tmja: 6000, annee: 2019, pkDebut: null, pkFin: null } });
  });

  it('accepte une portion, et traite une portion qui couvre toute la route comme la route', () => {
    expect(verifierTrafic({ tmja: 4200, annee: 2021, pkDebut: '3,5', pkFin: 10 }, ROUTE, 2026)).toEqual({
      trafic: { tmja: 4200, annee: 2021, pkDebut: 3.5, pkFin: 10 },
    });
    expect(verifierTrafic({ tmja: 4200, annee: 2021, pkDebut: 0, pkFin: 25 }, ROUTE, 2026)).toMatchObject({ trafic: { pkDebut: null, pkFin: null } });
  });

  it('TMJA strictement positif et entier, année obligatoire et plausible', () => {
    for (const tmja of [0, -5, '12,5', '', 'beaucoup', 300_000]) {
      expect(verifierTrafic({ tmja, annee: 2020 }, ROUTE, 2026), String(tmja)).toHaveProperty('champs.tmja');
    }
    for (const annee of ['', 1980, 2027, '2020,5']) {
      expect(verifierTrafic({ tmja: 5000, annee }, ROUTE, 2026), String(annee)).toHaveProperty('champs.annee');
    }
  });

  it('refuse une portion incomplète, inversée ou hors de la route', () => {
    expect(verifierTrafic({ tmja: 5000, annee: 2020, pkDebut: 3 }, ROUTE, 2026)).toHaveProperty('champs.pkFin');
    expect(verifierTrafic({ tmja: 5000, annee: 2020, pkDebut: 8, pkFin: 3 }, ROUTE, 2026)).toHaveProperty('champs.pkFin');
    expect(verifierTrafic({ tmja: 5000, annee: 2020, pkDebut: 20, pkFin: 30 }, ROUTE, 2026)).toHaveProperty('champs.pkFin');
  });
});

describe('tmjaRetenu', () => {
  const route = (tmja: number, annee: number) => ({ tmja, annee, pkDebut: null, pkFin: null });
  const portion = (tmja: number, annee: number, pkDebut: number, pkFin: number) => ({ tmja, annee, pkDebut, pkFin });
  const section = { pkDebut: 4, pkFin: 5 };

  it('la mesure la plus récente dans la période', () => {
    expect(tmjaRetenu([route(5000, 2017), route(6000, 2020), route(7000, 2023)], section, { debut: 2017, fin: 2021 })?.tmja).toBe(6000);
  });

  it('sinon la plus proche de la période, la plus récente à égalité', () => {
    expect(tmjaRetenu([route(5000, 2012), route(7000, 2024)], section, { debut: 2017, fin: 2021 })?.tmja).toBe(7000);
    expect(tmjaRetenu([route(5000, 2014), route(7000, 2024)], section, { debut: 2017, fin: 2021 })?.tmja).toBe(7000);
    expect(tmjaRetenu([route(5000, 2015), route(7000, 2024)], section, { debut: 2017, fin: 2021 })?.tmja).toBe(5000);
  });

  it('une mesure de portion qui couvre la section passe avant celle de toute la route', () => {
    const mesures = [route(6000, 2020), portion(9000, 2018, 3, 6), portion(1000, 2020, 10, 12)];
    expect(tmjaRetenu(mesures, section, { debut: 2017, fin: 2021 })?.tmja).toBe(9000);
    expect(tmjaRetenu(mesures, { pkDebut: 7, pkFin: 8 }, { debut: 2017, fin: 2021 })?.tmja).toBe(6000);
  });

  it('aucune mesure utilisable : null (densité seule)', () => {
    expect(tmjaRetenu([portion(9000, 2018, 10, 12)], section, { debut: 2017, fin: 2021 })).toBeNull();
    expect(tmjaRetenu([], section, { debut: 2017, fin: 2021 })).toBeNull();
  });
});
