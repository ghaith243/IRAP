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

  it('ignore la page demandée si ce compte n’a pas le droit de l’ouvrir (changement de compte)', () => {
    const valideur = { roles: ['valideur' as const], doitChangerMotDePasse: false };
    expect(destinationApresConnexion({ pathname: '/admin/campagnes/abc' }, valideur)).toBe('/photos');
    expect(destinationApresConnexion({ pathname: '/admin/campagnes/abc' }, collecteur)).toBe('/collecte');
    expect(destinationApresConnexion({ pathname: '/photos/abc', search: '?x=1' }, valideur)).toBe('/photos/abc?x=1');
    expect(destinationApresConnexion({ pathname: '/photos/abc' }, admin)).toBe('/admin/comptes');
    expect(destinationApresConnexion({ pathname: '/page-inconnue' }, admin)).toBe('/admin/comptes');
  });

  it('sans page demandée : collecteur → /collecte (même administrateur), administrateur seul → /admin/comptes, valideur → /photos', () => {
    expect(destinationApresConnexion(undefined, collecteur)).toBe('/collecte');
    expect(destinationApresConnexion(undefined, { roles: ['collecteur', 'administrateur'], doitChangerMotDePasse: false })).toBe('/collecte');
    expect(destinationApresConnexion(undefined, admin)).toBe('/admin/comptes');
    expect(destinationApresConnexion(null, { roles: ['valideur'], doitChangerMotDePasse: false })).toBe('/photos');
  });

  it('une demande qui est une adresse extérieure ou /connexion comme page demandée arrive quand même à sa page d’arrivée', () => {
    expect(destinationApresConnexion({ pathname: '/connexion' }, collecteur)).toBe('/collecte');
    expect(destinationApresConnexion({ pathname: '//pirate.example' }, collecteur)).toBe('/collecte');
  });

  it('un collecteur dont le mot de passe est temporaire va d’abord le changer', () => {
    expect(destinationApresConnexion(undefined, { ...collecteur, doitChangerMotDePasse: true })).toBe('/mot-de-passe');
  });
});
