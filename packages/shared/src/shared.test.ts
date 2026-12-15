import { describe, expect, it } from 'vitest';
import {
  ATTRIBUTS,
  CODES_ATTRIBUTS,
  LIBELLES_VALEURS,
  PARAMETRES_DEFAUT,
  estValeurAutorisee,
  etoilesDepuisSrs,
  valeurTranche,
} from './index';

describe('attributs', () => {
  it('compte les 8 attributs du cahier des charges', () => {
    expect(CODES_ATTRIBUTS).toHaveLength(8);
  });

  it('donne un libellé à chaque valeur autorisée', () => {
    for (const code of CODES_ATTRIBUTS) {
      for (const valeur of ATTRIBUTS[code].valeurs) {
        expect(LIBELLES_VALEURS[valeur], `${code}.${valeur}`).toBeDefined();
      }
    }
  });

  it('refuse les valeurs hors liste', () => {
    expect(estValeurAutorisee('glissiere', 'presente')).toBe(true);
    expect(estValeurAutorisee('glissiere', 'cassee')).toBe(false);
    expect(estValeurAutorisee('inconnu', 'oui')).toBe(false);
  });
});

describe('paramètres par défaut', () => {
  it('a des bandes croissantes pour chaque catégorie', () => {
    for (const cle of ['bandes.occupants', 'bandes.motocyclistes', 'bandes.pietons', 'bandes.cyclistes'] as const) {
      const bornes = PARAMETRES_DEFAUT[cle];
      expect([...bornes].sort((a, b) => a - b)).toEqual([...bornes]);
    }
  });

  it('lit les tranches de vitesse comme le §3.3', () => {
    const fv = PARAMETRES_DEFAUT['vitesse.facteur'];
    expect(valeurTranche(fv, 50)).toBe(0.4);
    expect(valeurTranche(fv, 51)).toBe(0.7);
    expect(valeurTranche(fv, 90)).toBe(1.0);
    expect(valeurTranche(fv, 100)).toBe(1.5);
    expect(valeurTranche(PARAMETRES_DEFAUT['pl.gravite'], 60)).toBe(6);
  });

  it('convertit un SRS en étoiles avec les bandes iRAP', () => {
    const b = PARAMETRES_DEFAUT['bandes.occupants'];
    expect(etoilesDepuisSrs(b, 2.4)).toBe(5);
    expect(etoilesDepuisSrs(b, 3.4)).toBe(4);
    expect(etoilesDepuisSrs(b, 12.4)).toBe(3);
    expect(etoilesDepuisSrs(b, 19.2)).toBe(2);
    expect(etoilesDepuisSrs(b, 30.3)).toBe(1);
  });
});
