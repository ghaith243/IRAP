import { describe, expect, it } from 'vitest';
import { ELEMENTS_MENU, elementsVisibles, pageAccueilPour, peutAcceder, rolesRequis } from './menu';

const chemins = (roles: Parameters<typeof elementsVisibles>[0]) => elementsVisibles(roles).map((e) => e.chemin);

describe('elementsVisibles', () => {
  it('un visiteur non connecté ne voit que les écrans publics', () => {
    expect(chemins(null)).toEqual(['/test-pwa']);
  });

  it('l’administrateur voit les comptes, les routes, les campagnes, les accidents et les paramètres, mais pas la collecte', () => {
    expect(chemins(['administrateur'])).toEqual(['/', '/annotation', '/admin/comptes', '/admin/routes', '/admin/campagnes', '/admin/accidents', '/admin/parametres', '/test-pwa']);
  });

  it('le collecteur voit la collecte, mais ni les comptes ni les routes', () => {
    expect(chemins(['collecteur'])).toEqual(['/', '/collecte', '/test-pwa']);
  });

  it('le valideur et le consultant voient les photos des campagnes (US-111)', () => {
    expect(chemins(['consultant'])).toEqual(['/', '/photos', '/etoiles', '/risque', '/test-pwa']);
    expect(chemins(['valideur'])).toContain('/photos');
  });

  it('la validation est réservée au valideur (US-206)', () => {
    expect(chemins(['valideur'])).toEqual(['/', '/photos', '/validation', '/annotation', '/test-pwa']);
    expect(rolesRequis('/validation')).toEqual(['valideur']);
  });

  it('les rôles se cumulent : un seul rôle en commun suffit', () => {
    expect(chemins(['collecteur', 'administrateur'])).toEqual(['/', '/collecte', '/annotation', '/admin/comptes', '/admin/routes', '/admin/campagnes', '/admin/accidents', '/admin/parametres', '/test-pwa']);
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

  it('la collecte (écran, détail d’une campagne, « Mes photos ») est réservée au collecteur : un administrateur seul est refusé', () => {
    expect(rolesRequis('/collecte')).toEqual(['collecteur']);
    const collecte = ELEMENTS_MENU.find((e) => e.chemin === '/collecte')!;
    expect(peutAcceder(collecte, ['collecteur'])).toBe(true);
    expect(peutAcceder(collecte, ['collecteur', 'administrateur'])).toBe(true);
    expect(peutAcceder(collecte, ['administrateur'])).toBe(false);
    expect(peutAcceder(collecte, ['valideur', 'consultant'])).toBe(false);
    expect(peutAcceder(collecte, null)).toBe(false);
  });

  it('les campagnes (liste, création, fiche) sont réservées à l’administrateur', () => {
    expect(rolesRequis('/admin/campagnes')).toEqual(['administrateur']);
    const campagnes = ELEMENTS_MENU.find((e) => e.chemin === '/admin/campagnes')!;
    expect(peutAcceder(campagnes, ['collecteur', 'valideur', 'consultant'])).toBe(false);
    expect(peutAcceder(campagnes, ['administrateur'])).toBe(true);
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
  it('tout compte qui a le rôle collecteur → /collecte, même avec d’autres rôles (administrateur compris)', () => {
    expect(pageAccueilPour(['collecteur'])).toBe('/collecte');
    expect(pageAccueilPour(['collecteur', 'valideur'])).toBe('/collecte');
    expect(pageAccueilPour(['collecteur', 'administrateur'])).toBe('/collecte');
  });

  it('administrateur sans le rôle collecteur → /admin/comptes', () => {
    expect(pageAccueilPour(['administrateur'])).toBe('/admin/comptes');
    expect(pageAccueilPour(['administrateur', 'valideur'])).toBe('/admin/comptes');
  });

  it('valideur ou consultant → /photos ; sans rôle → l’accueil', () => {
    expect(pageAccueilPour(['valideur'])).toBe('/photos');
    expect(pageAccueilPour(['consultant', 'valideur'])).toBe('/photos');
    expect(pageAccueilPour([])).toBe('/');
  });
});
