import { erreurMotDePasse } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { genererMotDePasse } from './generer';

describe('genererMotDePasse', () => {
  it('fait 14 caractères par défaut, acceptés par la règle de l’API', () => {
    for (let i = 0; i < 50; i++) {
      const m = genererMotDePasse();
      expect(m).toHaveLength(14);
      expect(erreurMotDePasse(m)).toBeNull();
    }
  });

  it('contient une minuscule, une majuscule et un chiffre, sans caractère ambigu (0 O 1 l I)', () => {
    for (let i = 0; i < 200; i++) {
      const m = genererMotDePasse(10);
      expect(m).toMatch(/[a-z]/);
      expect(m).toMatch(/[A-Z]/);
      expect(m).toMatch(/\d/);
      expect(m).not.toMatch(/[01OlI]/);
    }
  });

  it('ne se répète pas', () => {
    const tirages = new Set(Array.from({ length: 100 }, () => genererMotDePasse()));
    expect(tirages.size).toBe(100);
  });

  it('suit la source de hasard qu’on lui donne (tests déterministes)', () => {
    const suite = () => {
      let c = 0;
      return () => new Uint32Array([c++ * 7919]);
    };
    expect(genererMotDePasse(12, suite())).toBe(genererMotDePasse(12, suite()));
  });

  it('refuse une longueur de moins de 8', () => {
    expect(() => genererMotDePasse(7)).toThrow();
  });
});
