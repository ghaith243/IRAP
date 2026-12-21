import { describe, expect, it } from 'vitest';
import {
  NIVEAUX_RISQUE,
  caseCroisement,
  etoilesDeSection,
  avertissementPeriode,
  classerSections,
  decouperSections,
  densiteAccidents,
  indexSection,
  lirePeriode,
  mesurerRisque,
  niveauRisque,
  plusRisquees,
  statistiquesAccidents,
  rattacherAccidents,
  risqueRapporteAuTrafic,
} from './sections';

describe('decouperSections', () => {
  it('coupe tous les kilomètres à partir du PK de début', () => {
    const s = decouperSections({ pkDebut: 0, pkFin: 3 }, 1);
    expect(s).toEqual([
      { numero: 1, pkDebut: 0, pkFin: 1, longueurKm: 1 },
      { numero: 2, pkDebut: 1, pkFin: 2, longueurKm: 1 },
      { numero: 3, pkDebut: 2, pkFin: 3, longueurKm: 1 },
    ]);
  });

  it('la dernière section est plus courte et garde sa vraie longueur', () => {
    const s = decouperSections({ pkDebut: 12.3, pkFin: 15.05 }, 1);
    expect(s.map((x) => [x.pkDebut, x.pkFin, x.longueurKm])).toEqual([
      [12.3, 13.3, 1],
      [13.3, 14.3, 1],
      [14.3, 15.05, 0.75],
    ]);
  });

  it('une autre longueur donne un autre découpage, sans erreur d’arrondi', () => {
    const s = decouperSections({ pkDebut: 0, pkFin: 1 }, 0.1);
    expect(s).toHaveLength(10);
    expect(s.at(-1)).toEqual({ numero: 10, pkDebut: 0.9, pkFin: 1, longueurKm: 0.1 });
    expect(decouperSections({ pkDebut: 0, pkFin: 25 }, 2)).toHaveLength(13);
  });

  it('rien pour une longueur ou une route impossible', () => {
    expect(decouperSections({ pkDebut: 0, pkFin: 3 }, 0)).toEqual([]);
    expect(decouperSections({ pkDebut: 3, pkFin: 3 }, 1)).toEqual([]);
  });
});

describe('rattacher les accidents par leur PK', () => {
  const sections = decouperSections({ pkDebut: 0, pkFin: 2.5 }, 1);

  it('un PK sur une limite va dans la section qui commence là ; le PK de fin dans la dernière', () => {
    expect(indexSection(sections, 0)).toBe(0);
    expect(indexSection(sections, 0.999)).toBe(0);
    expect(indexSection(sections, 1)).toBe(1);
    expect(indexSection(sections, 2.5)).toBe(2);
    expect(indexSection(sections, 2.6)).toBeNull();
  });

  it('compte par section et par gravité, et signale les accidents hors route', () => {
    const r = rattacherAccidents(sections, [
      { pk: 0.4, gravite: 'deces' },
      { pk: 0.9, gravite: 'blessure_grave' },
      { pk: 2.2, gravite: 'blessure_legere' },
      { pk: 7, gravite: 'deces' },
    ]);
    expect(r.sections.map((s) => s.accidents)).toEqual([
      { total: 2, fsi: 2, fi: 1, deces: 1, blessure_grave: 1, blessure_legere: 0 },
      { total: 0, fsi: 0, fi: 0, deces: 0, blessure_grave: 0, blessure_legere: 0 },
      { total: 1, fsi: 0, fi: 0, deces: 0, blessure_grave: 0, blessure_legere: 1 },
    ]);
    expect(r.horsRoute).toBe(1);
  });
});

describe('période d’analyse (US-405)', () => {
  it('années de début et de fin, comptées en entier', () => {
    expect(lirePeriode('2017', 2021, 2026)).toEqual({ periode: { debut: 2017, fin: 2021, nbAnnees: 5 } });
    expect(lirePeriode(2020, 2020, 2026)).toEqual({ periode: { debut: 2020, fin: 2020, nbAnnees: 1 } });
  });

  it('refuse une fin avant le début, une année absente, future ou mal écrite', () => {
    expect(lirePeriode(2021, 2017, 2026)).toHaveProperty('champs.fin');
    expect(lirePeriode(undefined, 2021, 2026)).toHaveProperty('champs.debut');
    expect(lirePeriode(2017, 2030, 2026)).toHaveProperty('champs.fin');
    expect(lirePeriode('20a7', 2021, 2026)).toHaveProperty('champs.debut');
  });

  it('avertit sous 3 ans, pas à partir de 3 ans', () => {
    expect(avertissementPeriode({ debut: 2020, fin: 2021, nbAnnees: 2 })).toContain('2 ans');
    expect(avertissementPeriode({ debut: 2019, fin: 2021, nbAnnees: 3 })).toBeNull();
    expect(avertissementPeriode(null)).toBeNull();
  });
});

describe('densité et risque rapporté au trafic (US-406)', () => {
  it('l’exemple du cahier des charges : 1 km, 5 ans, 4 F&SI, TMJA 6 000 → 0,8 et ≈ 0,37', () => {
    expect(densiteAccidents(4, 1, 5)).toBeCloseTo(0.8, 10);
    expect(risqueRapporteAuTrafic(4, 6000, 1, 5)).toBeCloseTo(0.3653, 4);
    expect(risqueRapporteAuTrafic(4, 6000, 1, 5).toFixed(2)).toBe('0.37');
  });

  it('la dernière section, plus courte, compte pour sa vraie longueur', () => {
    expect(densiteAccidents(1, 0.5, 2)).toBe(1);
  });

  it('par section : TMJA de la portion d’abord, sinon de la route ; sans TMJA, densité seule', () => {
    const sections = rattacherAccidents(decouperSections({ pkDebut: 0, pkFin: 3 }, 1), [
      { pk: 0.5, gravite: 'deces' },
      { pk: 1.5, gravite: 'blessure_grave' },
      { pk: 1.6, gravite: 'blessure_legere' },
    ]).sections;
    const periode = { debut: 2017, fin: 2021, nbAnnees: 5 };
    const r = mesurerRisque(sections, periode, [
      { tmja: 6000, annee: 2019, pkDebut: null, pkFin: null },
      { tmja: 12000, annee: 2020, pkDebut: 1, pkFin: 2 },
    ]);
    expect(r.map((s) => s.tmja)).toEqual([
      { valeur: 6000, annee: 2019, portion: false },
      { valeur: 12000, annee: 2020, portion: true },
      { valeur: 6000, annee: 2019, portion: false },
    ]);
    expect(r[0]!.densite).toBeCloseTo(0.2, 10);
    expect(r[1]!.risqueTrafic).toBeCloseTo(risqueRapporteAuTrafic(1, 12000, 1, 5), 12);
    expect(r[2]!.risqueTrafic).toBe(0);
    // FI : seul le décès de la 1re section compte.
    expect(r.map((x) => x.fi.densite)).toEqual([0.2, 0, 0]);
    expect(r[0]!.fi.risqueTrafic).toBeCloseTo(risqueRapporteAuTrafic(1, 6000, 1, 5), 12);

    const sansTrafic = mesurerRisque(sections, periode, []);
    expect(sansTrafic.every((s) => s.tmja === null && s.risqueTrafic === null && s.densite !== null)).toBe(true);
    expect(mesurerRisque(sections, null, []).every((s) => s.densite === null)).toBe(true);
  });
});

describe('niveaux de risque (US-407)', () => {
  const bornes = [0.1, 0.25, 0.5, 1];

  it('premier intervalle qui contient la valeur : une borne atteinte fait monter d’un niveau', () => {
    expect([0, 0.09, 0.1, 0.3, 0.5, 0.99, 1, 7].map((v) => niveauRisque(bornes, v))).toEqual([1, 1, 2, 3, 4, 4, 5, 5]);
    expect(niveauRisque(bornes, null)).toBeNull();
  });

  it('5 niveaux, du vert au noir', () => {
    expect(NIVEAUX_RISQUE.map((n) => n.nom)).toEqual(['vert', 'jaune', 'orange', 'rouge', 'noir']);
  });

  it('l’exemple du cahier des charges est rouge avec les bornes par défaut ; sans TMJA, pas de niveau de risque', () => {
    const [s] = classerSections(
      [
        { densite: 0.8, risqueTrafic: risqueRapporteAuTrafic(4, 6000, 1, 5) },
        { densite: 0, risqueTrafic: null },
      ],
      {
        densite: bornes,
        risqueTrafic: [0.05, 0.1, 0.2, 0.4],
      },
    );
    expect(s!.niveaux).toEqual({ densite: 4, risqueTrafic: 4 });
    expect(classerSections([{ densite: 0, risqueTrafic: null }], { densite: bornes, risqueTrafic: [0.05, 0.1, 0.2, 0.4] })[0]!.niveaux).toEqual({
      densite: 1,
      risqueTrafic: null,
    });
  });
});

describe('niveaux sur les FI (US-408)', () => {
  it('mêmes bornes que les F&SI, appliquées aux mesures FI', () => {
    const [s] = classerSections([{ densite: 0.8, risqueTrafic: 0.37, fi: { densite: 0.2, risqueTrafic: null } }], {
      densite: [0.1, 0.25, 0.5, 1],
      risqueTrafic: [0.05, 0.1, 0.2, 0.4],
    });
    expect(s!.niveaux).toEqual({ densite: 4, risqueTrafic: 4 });
    expect(s!.niveauxFi).toEqual({ densite: 2, risqueTrafic: null });
  });
});

describe('sections les plus risquées (US-409)', () => {
  const sec = (numero: number, densite: number, risque: number | null, fsi: number, densiteFi = 0) => ({
    numero,
    densite,
    risqueTrafic: risque,
    fi: { densite: densiteFi, risqueTrafic: null },
    accidents: { total: fsi, fsi, fi: 0, deces: 0, blessure_grave: fsi, blessure_legere: 0 },
  });
  const sections = [sec(1, 0.4, 0.1, 2), sec(2, 0, 0, 0), sec(3, 1.2, null, 6, 0.4), sec(4, 0.4, 0.3, 2), sec(5, 0.8, 0.2, 4)];

  it('de la plus risquée à la moins risquée, sans les sections à zéro ; à égalité, l’ordre des PK', () => {
    expect(plusRisquees(sections, 'densite', 'fsi').map((s) => s.numero)).toEqual([3, 5, 1, 4]);
  });

  it('sur le risque rapporté au trafic, une section sans TMJA n’est pas classée ; sur les FI, seules celles qui ont un décès', () => {
    expect(plusRisquees(sections, 'risqueTrafic', 'fsi').map((s) => s.numero)).toEqual([4, 5, 1]);
    expect(plusRisquees(sections, 'densite', 'fi').map((s) => s.numero)).toEqual([3]);
  });

  it('10 au plus', () => {
    const beaucoup = Array.from({ length: 15 }, (_, i) => sec(i + 1, i + 1, null, 1));
    expect(plusRisquees(beaucoup, 'densite', 'fsi').map((s) => s.numero)).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 7, 6]);
  });
});

describe('statistiques d’accidents (US-409)', () => {
  it('par année (toutes celles de la période), par gravité et par usager', () => {
    const s = statistiquesAccidents(
      [
        { annee: 2018, gravite: 'deces', usager: 'pieton' },
        { annee: 2018, gravite: 'blessure_legere', usager: 'vehicule' },
        { annee: 2020, gravite: 'blessure_grave', usager: 'pieton' },
      ],
      { debut: 2017, fin: 2020, nbAnnees: 4 },
    );
    expect(s.parAnnee).toEqual([
      { annee: 2017, total: 0, fsi: 0, fi: 0 },
      { annee: 2018, total: 2, fsi: 1, fi: 1 },
      { annee: 2019, total: 0, fsi: 0, fi: 0 },
      { annee: 2020, total: 1, fsi: 1, fi: 0 },
    ]);
    expect(s.parGravite).toEqual({ deces: 1, blessure_grave: 1, blessure_legere: 1 });
    expect(s.parUsager).toMatchObject({ pieton: 2, vehicule: 1, motocycliste: 0, cycliste: 0 });
    expect(s.parUsager.fsi.pieton).toBe(2);
  });
});

describe('croisement accidents × étoiles (US-410)', () => {
  const section = { pkDebut: 2, pkFin: 3, longueurKm: 1 };
  const segments = (etoiles: (number | null)[]) => etoiles.map((occupants, i) => ({ pkDebut: 2 + i / 10, pkFin: 2 + (i + 1) / 10, occupants }));

  it('« 1 ou 2 étoiles » si plus de la moitié de la longueur l’est, pour les occupants', () => {
    expect(etoilesDeSection(section, segments([1, 2, 2, 1, 2, 2, 3, 4, 3, 3]))).toEqual({ kmNotes: 1, kmFaibles: 0.6, classe: 'faibles' });
    expect(etoilesDeSection(section, segments([1, 2, 2, 1, 2, 3, 3, 4, 3, 3])).classe).toBe('bonnes');
  });

  it('pas classée tant que moins de la moitié de la section a des étoiles ; seule la partie commune d’un segment compte', () => {
    expect(etoilesDeSection(section, segments([1, 1, 1, 1, null, null, null, null, null, null]))).toEqual({ kmNotes: 0.4, kmFaibles: 0.4, classe: null });
    expect(etoilesDeSection(section, [{ pkDebut: 1.5, pkFin: 2.6, occupants: 1 }])).toEqual({ kmNotes: 0.6, kmFaibles: 0.6, classe: 'faibles' });
  });

  it('les 4 cases : « beaucoup d’accidents » à partir du niveau orange', () => {
    const faibles = { kmNotes: 1, kmFaibles: 1, classe: 'faibles' as const };
    const bonnes = { kmNotes: 1, kmFaibles: 0, classe: 'bonnes' as const };
    expect(caseCroisement(3, faibles)).toBe('danger_confirme');
    expect(caseCroisement(2, faibles)).toBe('risque_cache');
    expect(caseCroisement(5, bonnes)).toBe('comportement');
    expect(caseCroisement(1, bonnes)).toBe('peu_risquee');
    expect(caseCroisement(null, faibles)).toBeNull();
    expect(caseCroisement(4, { kmNotes: 0, kmFaibles: 0, classe: null })).toBeNull();
  });
});
