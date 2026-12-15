import { describe, expect, it } from 'vitest';
import { dimensionsCapture } from './capture';

describe('dimensionsCapture', () => {
  it('réduit une image 1920×1080 à 1280 px de large en gardant les proportions', () => {
    expect(dimensionsCapture(1920, 1080)).toEqual({ largeur: 1280, hauteur: 720 });
  });

  it('ne l’agrandit jamais', () => {
    expect(dimensionsCapture(640, 480)).toEqual({ largeur: 640, hauteur: 480 });
  });

  it('sert aussi aux miniatures', () => {
    expect(dimensionsCapture(1280, 720, 320)).toEqual({ largeur: 320, hauteur: 180 });
  });

  it('refuse une image vide', () => {
    expect(() => dimensionsCapture(0, 0)).toThrow(/dimensions/);
  });
});
