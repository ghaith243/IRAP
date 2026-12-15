import { describe, expect, it } from 'vitest';
import { aujourdhui, dateChamp, dateFr } from './libelles';

describe('dates de campagne', () => {
  it('affiche le jour enregistré, sans décalage de fuseau', () => {
    expect(dateFr('2026-12-20T00:00:00.000Z')).toBe('20/12/2026');
    expect(dateChamp('2026-12-20T00:00:00.000Z')).toBe('2026-12-20');
  });

  it('aujourd’hui a le format d’un champ date', () => {
    expect(aujourdhui()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
