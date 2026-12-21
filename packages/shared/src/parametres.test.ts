import { describe, expect, it } from 'vitest';
import { CLES_PARAMETRES, GROUPES_PARAMETRES, PARAMETRES_DEFAUT, estCleParametre, verifierParametre } from './parametres';

const ok = (cle: Parameters<typeof verifierParametre>[0], v: unknown) => 'valeur' in verifierParametre(cle, v);

describe('paramètres', () => {
  it('chaque paramètre a un libellé, une seule fois', () => {
    expect(GROUPES_PARAMETRES.flatMap((g) => Object.keys(g.parametres)).sort()).toEqual([...CLES_PARAMETRES].sort());
  });

  it('toutes les valeurs d’origine sont acceptées telles quelles', () => {
    for (const cle of CLES_PARAMETRES) expect(verifierParametre(cle, PARAMETRES_DEFAUT[cle]), cle).toEqual({ valeur: PARAMETRES_DEFAUT[cle] });
  });

  it('estCleParametre ne se laisse pas prendre par les propriétés d’un objet', () => {
    expect(estCleParametre('sr.probabilite')).toBe(true);
    expect(estCleParametre('toString')).toBe(false);
  });
});

describe('verifierParametre', () => {
  it('nombres : positifs, entre 0 et 1 pour l’IA, au moins 1 pour un multiplicateur', () => {
    expect(ok('cf.gravite.occupants', 5)).toBe(true);
    for (const v of [0, -1, NaN, Infinity, '5', null]) expect(ok('cf.gravite.occupants', v), String(v)).toBe(false);
    expect(ok('ia.seuil_confiance', 80)).toBe(false);
    expect(ok('pl.multiplicateur_visibles', 0.5)).toBe(false);
  });

  it('longueur des sections d’analyse : de 0,1 à 10 km', () => {
    expect(verifierParametre('risque.longueur_section_km', 0.5)).toEqual({ valeur: 0.5 });
    expect(verifierParametre('risque.longueur_section_km', 0.05)).toHaveProperty('erreur');
    expect(verifierParametre('risque.longueur_section_km', 12)).toHaveProperty('erreur');
  });

  it('bornes des niveaux de risque : quatre bornes strictement croissantes, comme les bandes', () => {
    expect(verifierParametre('niveaux.densite', [0.2, 0.4, 0.6, 0.8])).toEqual({ valeur: [0.2, 0.4, 0.6, 0.8] });
    expect(verifierParametre('niveaux.risque_trafic', [0.2, 0.1, 0.3, 0.4])).toHaveProperty('erreur');
    expect(verifierParametre('niveaux.densite', [0.1, 0.2, 0.3])).toHaveProperty('erreur');
  });

  it('facteurs : exactement les mêmes valeurs d’attribut, remises dans l’ordre', () => {
    expect(verifierParametre('ci.probabilite', { t_ou_x: 2, aucune: 0, giratoire: 0.4 })).toEqual({ valeur: { aucune: 0, giratoire: 0.4, t_ou_x: 2 } });
    expect(ok('ci.probabilite', { aucune: 0, giratoire: 0.4 })).toBe(false);
    expect(ok('ci.probabilite', { aucune: 0, giratoire: 0.4, t_ou_x: 1, autre: 1 })).toBe(false);
    expect(ok('ci.probabilite', { aucune: -1, giratoire: 0.4, t_ou_x: 1 })).toBe(false);
  });

  it('bandes : quatre bornes strictement croissantes', () => {
    expect(ok('bandes.occupants', [1, 2, 3, 4])).toBe(true);
    expect(ok('bandes.occupants', [1, 2, 2, 4])).toBe(false);
    expect(ok('bandes.occupants', [1, 2, 3])).toBe(false);
  });

  it('tranches : vitesses croissantes, la dernière sans limite', () => {
    const t = (...maxs: (number | null)[]) => maxs.map((max) => ({ max, valeur: 1 }));
    expect(ok('vitesse.facteur', t(40, 60, 80, null))).toBe(true);
    expect(ok('vitesse.facteur', t(60, 40, 80, null))).toBe(false);
    expect(ok('vitesse.facteur', t(40, 60, 80, 100))).toBe(false);
    expect(ok('vitesse.facteur', t(40, 60, null))).toBe(false);
    expect(ok('vitesse.facteur', [1, 2, 3, 4])).toBe(false);
  });
});
