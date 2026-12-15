import { describe, expect, it } from 'vitest';
import { ErreurApi } from './api';
import { messageErreur, nombreOuNull } from './erreurs';

describe('messageErreur', () => {
  it('reprend le message de l’API', () => {
    expect(messageErreur(new ErreurApi(409, 'x', 'Un compte utilise déjà cet email'))).toBe('Un compte utilise déjà cet email');
  });

  it('ajoute le détail champ par champ', () => {
    expect(messageErreur(new ErreurApi(400, 'x', 'Requête invalide', { nom: 'Le nom est obligatoire', pkFin: 'Trop petit' }))).toBe(
      'Requête invalide : Le nom est obligatoire ; Trop petit',
    );
  });

  it('liste les problèmes des tronçons', () => {
    expect(messageErreur(new ErreurApi(400, 'troncons_invalides', 'Refusé', { problemes: ['Trou entre le PK 4 et le PK 5'] }))).toBe(
      'Refusé : Trou entre le PK 4 et le PK 5',
    );
  });

  it('ignore les détails qui ne sont pas du texte (longueurs, écart)', () => {
    expect(messageErreur(new ErreurApi(400, 'x', 'Écart', { longueurTraceKm: 10, ecart: 0.2 }))).toBe('Écart');
  });

  it('reste poli devant une erreur inconnue', () => {
    expect(messageErreur(new Error('boom'))).toBe('Une erreur inattendue est survenue.');
  });
});

describe('nombreOuNull', () => {
  it('lit les nombres avec virgule ou point', () => {
    expect(nombreOuNull('12,5')).toBe(12.5);
    expect(nombreOuNull(' 0.25 ')).toBe(0.25);
    expect(nombreOuNull('0')).toBe(0);
  });
  it('rend null pour vide ou illisible', () => {
    expect(nombreOuNull('')).toBeNull();
    expect(nombreOuNull('abc')).toBeNull();
    expect(nombreOuNull('1e999')).toBeNull();
  });
});
