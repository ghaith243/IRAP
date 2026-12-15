import { describe, expect, it } from 'vitest';
import { PALIERS_VITESSE, couleurVitesse } from './couleurs';

describe('couleurVitesse', () => {
  it('donne une couleur par palier, la même aux bornes d’un palier', () => {
    expect(couleurVitesse(30)).toBe(couleurVitesse(40));
    expect(couleurVitesse(50)).toBe(couleurVitesse(60));
    expect(couleurVitesse(90)).toBe(PALIERS_VITESSE[3]!.couleur);
  });

  it('change de couleur d’un palier à l’autre', () => {
    const couleurs = [10, 50, 70, 90, 100, 130].map(couleurVitesse);
    expect(new Set(couleurs).size).toBe(6);
  });

  it('couvre toute la plage de 10 à 130 km/h', () => {
    for (let v = 10; v <= 130; v += 10) expect(couleurVitesse(v)).toMatch(/^#[0-9a-f]{6}$/);
  });
});
