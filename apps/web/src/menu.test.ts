import { ROLES } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { ELEMENTS_MENU, elementsVisibles, pageAccueilPour, peutAcceder, rolesRequis } from './menu';

const chemins = (roles: Parameters<typeof elementsVisibles>[0]) => elementsVisibles(roles).map((e) => e.chemin);

describe('elementsVisibles', () => {
  it('un visiteur non connecté ne voit que les écrans publics', () => {
    expect(chemins(null)).toEqual(['/test-pwa']);
  });

  it('l’administrateur voit les comptes et les routes', () => {
    expect(chemins(['administrateur'])).toEqual(['/', '/admin/comptes', '/admin/routes', '/test-pwa']);
  });

  it('les autres rôles ne voient pas les comptes, mais voient l’accueil', () => {
    for (const role of ROLES.filter((r) => r !== 'administrateur')) {
      expect(chemins([role])).toEqual(['/', '/test-pwa']);
    }
  });

  it('les rôles se cumulent : un seul rôle en commun suffit', () => {
    expect(chemins(['collecteur', 'administrateur'])).toContain('/admin/comptes');
  });

  it('n’affiche pas les écrans hors menu', () => {
    expect(chemins(['administrateur'])).not.toContain('/mot-de-passe');
  });
});

describe('peutAcceder et rolesRequis', () => {
  it('chaque écran a un chemin unique', () => {
    const tous = ELEMENTS_MENU.map((e) => e.chemin);
    expect(new Set(tous).size).toBe(tous.length);
  });

  it('les routes (écriture) sont réservées à l’administrateur', () => {
    expect(rolesRequis('/admin/routes')).toEqual(['administrateur']);
  });

  it('les comptes sont réservés à l’administrateur', () => {
    expect(rolesRequis('/admin/comptes')).toEqual(['administrateur']);
    const comptes = ELEMENTS_MENU.find((e) => e.chemin === '/admin/comptes')!;
    expect(peutAcceder(comptes, ['collecteur', 'valideur', 'consultant'])).toBe(false);
    expect(peutAcceder(comptes, null)).toBe(false);
    expect(peutAcceder(comptes, ['administrateur'])).toBe(true);
  });

  it('le changement de mot de passe est ouvert à tout utilisateur connecté, mais pas aux visiteurs', () => {
    const el = ELEMENTS_MENU.find((e) => e.chemin === '/mot-de-passe')!;
    expect(rolesRequis('/mot-de-passe')).toBeUndefined();
    expect(peutAcceder(el, ['consultant'])).toBe(true);
    expect(peutAcceder(el, null)).toBe(false);
  });

  it('refuse un écran absent du tableau (une page oubliée dans menu.ts se voit tout de suite)', () => {
    expect(() => rolesRequis('/inconnu')).toThrow(/menu\.ts/);
  });
});

describe('pageAccueilPour', () => {
  it('administrateur → /admin/comptes, même avec d’autres rôles', () => {
    expect(pageAccueilPour(['administrateur'])).toBe('/admin/comptes');
    expect(pageAccueilPour(['collecteur', 'administrateur'])).toBe('/admin/comptes');
  });

  it('collecteur seul → l’accueil tant que /collecte n’existe pas', () => {
    expect(pageAccueilPour(['collecteur'])).toBe('/');
  });

  it('les autres → l’accueil', () => {
    expect(pageAccueilPour(['valideur'])).toBe('/');
    expect(pageAccueilPour(['consultant', 'valideur'])).toBe('/');
    expect(pageAccueilPour(['collecteur', 'valideur'])).toBe('/');
    expect(pageAccueilPour([])).toBe('/');
  });
});
