import { STATUTS_CAMPAGNE } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { transitionAutorisee } from './transitions';

describe('transitionAutorisee', () => {
  it('autorise preparee → en_cours et en_cours → terminee', () => {
    expect(transitionAutorisee('preparee', 'en_cours')).toBe(true);
    expect(transitionAutorisee('en_cours', 'terminee')).toBe(true);
  });

  it('refuse tout le reste', () => {
    const permises = new Set(['preparee>en_cours', 'en_cours>terminee']);
    for (const de of STATUTS_CAMPAGNE) {
      for (const vers of STATUTS_CAMPAGNE) {
        expect(transitionAutorisee(de, vers), `${de} → ${vers}`).toBe(permises.has(`${de}>${vers}`));
      }
    }
  });
});
