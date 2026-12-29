import type { AttributSegment, Origine } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { badge, badgeEnregistre, resumeOrigines } from './controle';

const a = (origine: Origine | null, valeurFinale: string | null = 'presente'): AttributSegment => ({
  nom: 'glissiere', valeurIA: 'presente', confiance: 0.9, valeurFinale, origine,
});

describe('origine des valeurs (US-207)', () => {
  it('donne le badge de la valeur enregistrée, aucun sans valeur finale', () => {
    expect(badgeEnregistre(a('validee'))).toBe('valide');
    expect(badgeEnregistre(a('manuelle'))).toBe('manuel');
    expect(badgeEnregistre(a('ia', null))).toBeNull();
  });

  it('résume les origines d’un segment', () => {
    expect(resumeOrigines([a('validee'), a('validee'), a('corrigee'), a('manuelle')])).toBe('2 validées · 1 corrigée · 1 saisie à la main');
  });

  it('photo inutilisable : tout choix est « Manuel »', () => {
    expect(badge(a(null, null), 'presente', 0.8, true)).toBe('manuel');
  });
});