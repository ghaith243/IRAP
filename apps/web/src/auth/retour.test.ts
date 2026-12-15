import { describe, expect, it } from 'vitest';
import { cheminDeRetour, destinationApresConnexion } from './retour';

describe('cheminDeRetour', () => {
  it('renvoie la page demandée, avec sa recherche et son ancre', () => {
    expect(cheminDeRetour({ pathname: '/routes/RN19', search: '?pk=3', hash: '#carte' })).toBe('/routes/RN19?pk=3#carte');
  });

  it('retombe sur l’accueil sans page demandée', () => {
    expect(cheminDeRetour(undefined)).toBe('/');
    expect(cheminDeRetour(null)).toBe('/');
    expect(cheminDeRetour({})).toBe('/');
  });

  it('n’accepte jamais une adresse extérieure', () => {
    expect(cheminDeRetour({ pathname: 'https://pirate.example' })).toBe('/');
    expect(cheminDeRetour({ pathname: '//pirate.example' })).toBe('/');
    expect(cheminDeRetour('/autre')).toBe('/');
  });

  it('ne renvoie jamais vers la page de connexion elle-même', () => {
    expect(cheminDeRetour({ pathname: '/connexion' })).toBe('/');
  });
});

describe('destinationApresConnexion', () => {
  const admin = { roles: ['administrateur' as const], doitChangerMotDePasse: false };
  const collecteur = { roles: ['collecteur' as const], doitChangerMotDePasse: false };

  it('envoie d’abord changer le mot de passe temporaire, quelle que soit la page demandée', () => {
    expect(destinationApresConnexion({ pathname: '/admin/comptes' }, { ...admin, doitChangerMotDePasse: true })).toBe('/mot-de-passe');
  });

  it('renvoie la page demandée avant la connexion', () => {
    expect(destinationApresConnexion({ pathname: '/test-pwa' }, collecteur)).toBe('/test-pwa');
    expect(destinationApresConnexion({ pathname: '/admin/comptes', search: '?actif=true' }, admin)).toBe('/admin/comptes?actif=true');
  });

  it('sans page demandée : administrateur → /admin/comptes, collecteur seul → / (pas encore d’écran de collecte), autres → /', () => {
    expect(destinationApresConnexion(undefined, admin)).toBe('/admin/comptes');
    expect(destinationApresConnexion(undefined, collecteur)).toBe('/');
    expect(destinationApresConnexion(null, { roles: ['valideur'], doitChangerMotDePasse: false })).toBe('/');
  });
});
