import { describe, expect, it } from 'vitest';
import { cheminDeRetour } from './retour';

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

  it('un collecteur sans page demandée arrive à la collecte, mais la page demandée garde la priorité', () => {
    expect(cheminDeRetour(undefined, ['collecteur'])).toBe('/collecte');
    expect(cheminDeRetour({ pathname: '/connexion' }, ['collecteur'])).toBe('/collecte');
    expect(cheminDeRetour({ pathname: '//pirate.example' }, ['collecteur'])).toBe('/collecte');
    expect(cheminDeRetour({ pathname: '/test-pwa' }, ['collecteur'])).toBe('/test-pwa');
  });
});
