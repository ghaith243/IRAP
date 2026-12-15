import { describe, expect, it } from 'vitest';
import { aUnRole, pageAccueilPour } from './acces';

describe('aUnRole', () => {
  it('vrai dès qu’un rôle est en commun', () => {
    expect(aUnRole(['collecteur'], ['collecteur', 'administrateur'])).toBe(true);
    expect(aUnRole(['consultant', 'administrateur'], ['collecteur', 'administrateur'])).toBe(true);
  });

  it('faux sans rôle en commun ou sans rôle', () => {
    expect(aUnRole(['valideur'], ['collecteur', 'administrateur'])).toBe(false);
    expect(aUnRole([], ['collecteur'])).toBe(false);
  });
});

describe('pageAccueilPour', () => {
  it('collecteur seul → /collecte', () => {
    expect(pageAccueilPour(['collecteur'])).toBe('/collecte');
  });

  it('tout autre cas → accueil', () => {
    expect(pageAccueilPour(['administrateur'])).toBe('/');
    expect(pageAccueilPour(['collecteur', 'valideur'])).toBe('/');
    expect(pageAccueilPour(['collecteur', 'administrateur'])).toBe('/');
    expect(pageAccueilPour([])).toBe('/');
  });
});
