import { describe, expect, it } from 'vitest';
import type { CodeAttribut } from './attributs';
import type { CategorieUsagers } from './domaine';
import { calculerEtoiles, facteurDominant, statistiquesEtoiles, tronconDuSegment, vitesseDeCalcul, type DonneesCalcul } from './etoiles';
import { PARAMETRES_DEFAUT } from './parametres';

/** Premier exemple du cahier des charges : les autres ne donnent que ce qui change. */
const ROUTE: Record<CodeAttribut, string> = {
  glissiere: 'absente', obstacle: 'lt_5m', accotement: 'etroit', separation: 'marquage_visible',
  intersection: 'aucune', trottoir: 'absent', pietons_cyclistes: 'non', voies: '1',
};
const AVEC_GLISSIERE = { glissiere: 'presente', accotement: 'large', separation: 'terre_plein' };
const calculer = (attributs: Partial<Record<CodeAttribut, string>>, vitesseKmh: number, extra: Partial<DonneesCalcul> = {}) =>
  calculerEtoiles({ attributs: { ...ROUTE, ...attributs }, vitesseKmh, pietonsPresents: true, cyclistesPresents: true, ...extra }, PARAMETRES_DEFAUT);

describe('les dix exemples du cahier des charges (§3.3, F3.7)', () => {
  it.each<[number, string, CategorieUsagers, Partial<Record<CodeAttribut, string>>, number, number, number]>([
    [1, 'chaussée unique, obstacle proche', 'occupants', {}, 90, 12.4, 3],
    [2, 'glissière, accotement large, terre-plein', 'occupants', AVEC_GLISSIERE, 90, 3.4, 4],
    [3, 'marquage effacé, sans accotement, en T', 'occupants', { separation: 'marquage_efface', accotement: 'absent', intersection: 't_ou_x' }, 100, 30.3, 1],
    [4, 'village sans trottoir, piétons visibles', 'pietons', { pietons_cyclistes: 'oui' }, 60, 12, 2],
    [5, 'village avec trottoir, aucun piéton visible', 'pietons', { trottoir: 'present' }, 60, 0.6, 4],
    [6, 'exemple 1 à moto', 'motocyclistes', {}, 90, 19.2, 2],
    [7, 'exemple 2 à moto', 'motocyclistes', AVEC_GLISSIERE, 90, 5.8, 3],
    [8, 'route rurale, cyclistes visibles', 'cyclistes', { pietons_cyclistes: 'oui' }, 90, 35, 2],
    [9, 'accotement large, aucun cycliste visible', 'cyclistes', { accotement: 'large' }, 90, 7.5, 4],
    [10, 'village, cyclistes visibles, en T', 'cyclistes', { accotement: 'absent', pietons_cyclistes: 'oui', intersection: 't_ou_x' }, 50, 21, 3],
  ])('exemple %i : %s (%s)', (_n, _nom, categorie, attributs, vitesse, srs, etoiles) => {
    expect(calculer(attributs, vitesse)[categorie]).toMatchObject({ statut: 'calcule', srs, etoiles });
  });
});

describe('calculerEtoiles', () => {
  it('garde le détail de chaque terme', () => {
    expect(calculer({}, 90).occupants).toMatchObject({
      termes: [
        { type: 'sr', probabilite: 1.4, gravite: 6, facteurVitesse: 1, score: 8.4 },
        { type: 'cf', probabilite: 1, gravite: 4, facteurVitesse: 1, score: 4 },
        { type: 'ci', probabilite: 0, gravite: 3, facteurVitesse: 1, score: 0 },
      ],
    });
  });

  it('occupants et motocyclistes toujours notés ; piétons et cyclistes seulement s’ils sont présents', () => {
    const r = calculer({}, 90, { pietonsPresents: false, cyclistesPresents: false });
    expect(r.pietons).toEqual({ statut: 'non_applicable' });
    expect(r.cyclistes).toEqual({ statut: 'non_applicable' });
    expect(r.occupants.statut).toBe('calcule');
    expect(r.motocyclistes.statut).toBe('calcule');
  });

  it('un SRS tombé pile sur une borne perd l’étoile, sans erreur d’arrondi', () => {
    const bandes = { ...PARAMETRES_DEFAUT, 'bandes.occupants': [2.5, 5, 12.4, 22.5] };
    const r = calculerEtoiles({ attributs: ROUTE, vitesseKmh: 90, pietonsPresents: false, cyclistesPresents: false }, bandes);
    expect(r.occupants).toMatchObject({ srs: 12.4, etoiles: 2 });
  });

  it('une vitesse GPS de 50,3 km/h compte comme 50', () => {
    expect(calculer({}, 50.3).occupants).toEqual(calculer({}, 50).occupants);
    expect(calculer({}, 50.6).occupants).toEqual(calculer({}, 51).occupants);
  });

  it('utilise les paramètres reçus', () => {
    const r = calculerEtoiles({ attributs: ROUTE, vitesseKmh: 90, pietonsPresents: false, cyclistesPresents: false }, { ...PARAMETRES_DEFAUT, 'cf.gravite.occupants': 5 });
    expect(r.occupants).toMatchObject({ srs: 13.4, etoiles: 2 });
  });
});

describe('statistiquesEtoiles', () => {
  const seg = (pkDebut: number, pkFin: number, occupants: number, pietons: number | null) => ({
    pkDebut,
    pkFin,
    etoiles: { occupants, motocyclistes: occupants, pietons, cyclistes: null },
  });

  it('compte en kilomètres, avec « non applicable » et « incomplet » à part', () => {
    const s = statistiquesEtoiles([seg(0, 0.1, 3, 1), seg(0.1, 0.3, 2, null), seg(0.3, 0.4, 5, 4), { pkDebut: 0.4, pkFin: 0.5, etoiles: null }]);
    expect(s.occupants).toEqual({ kmParEtoiles: [0, 0.2, 0.1, 0, 0.1], kmNonApplicable: 0, kmIncomplet: 0.1, kmTotal: 0.5, part3Plus: 0.5 });
    expect(s.pietons).toEqual({ kmParEtoiles: [0.1, 0, 0, 0.1, 0], kmNonApplicable: 0.2, kmIncomplet: 0.1, kmTotal: 0.5, part3Plus: 0.5 });
    expect(s.cyclistes.part3Plus).toBeNull();
  });

  it('un segment long pèse plus qu’un segment court', () => {
    expect(statistiquesEtoiles([seg(0, 0.3, 4, null), seg(0.3, 0.4, 1, null)]).occupants.part3Plus).toBe(0.75);
  });
});

describe('facteurDominant', () => {
  const dominant = (attributs: Partial<Record<CodeAttribut, string>>, categorie: CategorieUsagers) => {
    const a = { ...ROUTE, ...attributs };
    const r = calculer(attributs, 90)[categorie];
    return r.statut === 'calcule' ? facteurDominant(r.termes, a) : null;
  };

  it('dit en clair ce qui pèse le plus', () => {
    expect(dominant({}, 'occupants')).toEqual({ type: 'sr', cause: 'obstacle à moins de 5 m sans glissière' });
    expect(dominant({ glissiere: 'presente', accotement: 'large', separation: 'marquage_efface' }, 'occupants')).toEqual({ type: 'cf', cause: 'marquage central effacé ou absent' });
    expect(dominant({ obstacle: 'aucun', separation: 'terre_plein', intersection: 't_ou_x' }, 'motocyclistes')).toEqual({ type: 'ci', cause: 'intersection en T ou en X' });
    expect(dominant({}, 'pietons')).toEqual({ type: 'pl', cause: 'pas de trottoir' });
    expect(dominant({ accotement: 'absent' }, 'cyclistes')).toEqual({ type: 'cl', cause: 'accotement absent' });
  });

  it('avec une glissière, l’obstacle derrière elle n’est pas mis en cause', () => {
    expect(dominant({ glissiere: 'presente', separation: 'terre_plein' }, 'occupants')).toEqual({ type: 'sr', cause: 'accotement étroit' });
  });
});

describe('tronconDuSegment et vitesseDeCalcul', () => {
  const t = (pkDebut: number, pkFin: number, vitesseLimite: number, pietonsAttendus = false) => ({ pkDebut, pkFin, vitesseLimite, pietonsAttendus, cyclistesAttendus: false });

  it('prend le tronçon du segment, ou le plus défavorable des deux s’il est à cheval', () => {
    const troncons = [t(0, 1, 50, true), t(1, 2.05, 90), t(2.05, 3, 70, true)];
    expect(tronconDuSegment(troncons, { pkDebut: 0.9, pkFin: 1 })).toEqual({ vitesseLimite: 50, pietonsAttendus: true, cyclistesAttendus: false });
    expect(tronconDuSegment(troncons, { pkDebut: 1, pkFin: 1.1 })).toMatchObject({ vitesseLimite: 90, pietonsAttendus: false });
    expect(tronconDuSegment(troncons, { pkDebut: 2, pkFin: 2.1 })).toMatchObject({ vitesseLimite: 90, pietonsAttendus: true });
    expect(tronconDuSegment(troncons, { pkDebut: 3, pkFin: 3.1 })).toBeNull();
  });

  it('la vitesse la plus élevée des deux', () => {
    expect(vitesseDeCalcul(90, 62)).toBe(90);
    expect(vitesseDeCalcul(50, 62)).toBe(62);
    expect(vitesseDeCalcul(50, null)).toBe(50);
  });
});
