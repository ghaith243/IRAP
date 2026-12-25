import { describe, expect, it } from 'vitest';
import { compterKilometres, partValidee } from './avancement';

const s = (cle: string, photographie: boolean, valide: boolean) => ({ cle, km: 0.1, photographie, valide });

describe('avancement en kilomètres (US-310)', () => {
  it('compte les photographiés, les validés et les restants', () => {
    const k = compterKilometres([s('a', true, true), s('b', true, false), s('c', true, false), s('d', false, false)]);
    expect(k).toEqual({ photographies: 0.3, valides: 0.1, restants: 0.2 });
    expect(partValidee(k)).toBeCloseTo(1 / 3);
  });

  it('ne compte qu’une fois un morceau repris par deux campagnes', () => {
    expect(compterKilometres([s('a', true, false), s('a', false, true)])).toEqual({ photographies: 0.1, valides: 0.1, restants: 0 });
  });

  it('vaut 0 sans rien à valider', () => {
    expect(partValidee(compterKilometres([]))).toBe(0);
  });
});
