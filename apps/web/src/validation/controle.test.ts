import { completerAttributs, type AttributSegment, type ResumeSegment, type StatutSegment } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { actionClavier, badge, choixInitial, estComplet, prochainAControler } from './controle';

const attribut = (extra: Partial<AttributSegment> = {}): AttributSegment => ({
  nom: 'glissiere', valeurIA: 'absente', confiance: 0.9, valeurFinale: null, origine: 'ia', ...extra,
});

describe('choixInitial', () => {
  it('reprend la proposition de l’IA, ou la valeur finale si elle existe', () => {
    expect(choixInitial([attribut()])).toEqual({ glissiere: 'absente' });
    expect(choixInitial([attribut({ valeurFinale: 'presente' })])).toEqual({ glissiere: 'presente' });
  });

  it('laisse vide ce que l’IA n’a pas proposé : le segment est incomplet', () => {
    const choix = choixInitial(completerAttributs([attribut()]));
    expect(Object.keys(choix)).toEqual(['glissiere']);
    expect(estComplet(choix)).toBe(false);
  });
});

describe('badge', () => {
  it('suit la valeur choisie', () => {
    expect(badge(attribut(), 'absente', 0.8)).toBe('ia');
    expect(badge(attribut({ confiance: 0.79 }), 'absente', 0.8)).toBe('a_controler');
    expect(badge(attribut({ confiance: 0.8 }), 'absente', 0.8)).toBe('ia');
    expect(badge(attribut({ confiance: 0.5 }), 'presente', 0.8)).toBe('corrige');
    expect(badge(attribut({ valeurIA: null, confiance: null }), 'presente', 0.8)).toBe('manuel');
    expect(badge(attribut({ valeurIA: null, confiance: null }), undefined, 0.8)).toBe('a_saisir');
    expect(badge(attribut({ confiance: 0.5, valeurFinale: 'absente', origine: 'validee' }), 'absente', 0.8)).toBe('valide');
  });
});

describe('prochainAControler', () => {
  const liste = (...statuts: StatutSegment[]): ResumeSegment[] =>
    statuts.map((statut, numero) => ({ id: String(numero), numero, pkDebut: 0, pkFin: 0.1, statut, photos: [], confianceMin: null }));

  it('saute les segments déjà contrôlés et reprend au début', () => {
    expect(prochainAControler(liste('valide', 'rejete', 'a_valider'), 0)).toBe(2);
    expect(prochainAControler(liste('a_valider', 'valide', 'valide'), 2)).toBe(0);
    expect(prochainAControler(liste('a_valider', 'valide'), -1)).toBe(0);
  });

  it('null quand tout est contrôlé', () => {
    expect(prochainAControler(liste('valide', 'rejete'), 0)).toBeNull();
    expect(prochainAControler([], -1)).toBeNull();
  });
});

describe('actionClavier', () => {
  const t = (key: string, extra = {}) => ({ key, repeat: false, ctrlKey: false, altKey: false, metaKey: false, ...extra });

  it('V, chiffres et flèches', () => {
    expect(actionClavier(t('v'), false)).toEqual({ type: 'valider' });
    expect(actionClavier(t('V'), false)).toEqual({ type: 'valider' });
    expect(actionClavier(t('2'), false)).toEqual({ type: 'menu', nom: 'obstacle' });
    expect(actionClavier(t('ArrowLeft'), false)).toEqual({ type: 'aller', pas: -1 });
    expect(actionClavier(t('9'), false)).toBeNull();
  });

  it('dans un menu, seul V reste actif', () => {
    expect(actionClavier(t('v'), true)).toEqual({ type: 'valider' });
    expect(actionClavier(t('2'), true)).toBeNull();
    expect(actionClavier(t('ArrowRight'), true)).toBeNull();
  });

  it('ignore Ctrl+V et une touche gardée enfoncée', () => {
    expect(actionClavier(t('v', { ctrlKey: true }), false)).toBeNull();
    expect(actionClavier(t('v', { repeat: true }), false)).toBeNull();
  });
});
