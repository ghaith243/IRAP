import { CLES_PARAMETRES, PARAMETRES_DEFAUT } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { depuisTextes, enTextes, lignesDe, resumer } from './champs';

describe('champs d’un paramètre', () => {
  it('aller et retour sans perte, avec un champ à l’écran pour chaque texte', () => {
    for (const cle of CLES_PARAMETRES) {
      const valeur = PARAMETRES_DEFAUT[cle];
      const textes = enTextes(valeur);
      expect(depuisTextes(valeur, textes), cle).toEqual(valeur);
      expect(lignesDe(valeur, cle).flat().map((c) => c.id), cle).toEqual(Object.keys(textes));
    }
  });

  it('les bornes des niveaux de risque parlent de couleurs, pas d’étoiles', () => {
    expect(lignesDe(PARAMETRES_DEFAUT['niveaux.densite'], 'niveaux.densite').map((l) => l[0]!.avant)).toEqual(['Vert si <', 'Jaune si <', 'Orange si <', 'Rouge si < (noir au-delà)']);
    expect(lignesDe(PARAMETRES_DEFAUT['bandes.occupants'], 'bandes.occupants')[0]![0]!.avant).toBe('5 étoiles si SRS <');
  });

  it('lit la virgule, refuse un champ vide ou qui n’est pas un nombre', () => {
    expect(depuisTextes(4, { '': '4,5' })).toBe(4.5);
    expect(depuisTextes(4, { '': '' })).toBeNull();
    expect(depuisTextes([1, 2, 3, 4], { 0: '1', 1: 'x', 2: '3', 3: '4' })).toBeNull();
  });

  it('résume une valeur pour l’historique', () => {
    expect(resumer(PARAMETRES_DEFAUT['sr.probabilite'])).toBe('Large 1 · Étroit 1,4 · Absent 1,8');
    expect(resumer(PARAMETRES_DEFAUT['vitesse.facteur'])).toBe('≤ 50 km/h 0,4 · ≤ 70 km/h 0,7 · ≤ 90 km/h 1 · au-delà 1,5');
    expect(resumer(PARAMETRES_DEFAUT['bandes.pietons'])).toBe('0,2 · 1 · 7,5 · 15');
  });
});
