import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NIVEAUX, compterNiveaux, couleurDe, libelleDe, niveauDe } from './carte';

const note = { etoiles: { occupants: 3, motocyclistes: 2, pietons: null, cyclistes: null } };
const incomplet = { etoiles: null };

describe('carte des étoiles', () => {
  it('distingue une note, « non applicable » et « incomplet »', () => {
    expect(niveauDe(note, 'occupants')).toBe(3);
    expect(niveauDe(note, 'pietons')).toBe('na');
    expect(niveauDe(incomplet, 'occupants')).toBe('incomplet');
    expect(libelleDe('na')).toBe('Non applicable');
  });

  it('compte les segments de chaque niveau pour la catégorie choisie', () => {
    const c = compterNiveaux([note, note, incomplet], 'motocyclistes');
    expect([c.get(2), c.get(3), c.get('na'), c.get('incomplet')]).toEqual([2, 0, 0, 1]);
  });

  it('une couleur différente par niveau, la même que dans le tableau des étoiles', () => {
    expect(new Set(NIVEAUX.map((n) => n.couleur)).size).toBe(7);
    const css = readFileSync('src/styles.css', 'utf8');
    for (const n of [5, 4, 3, 2] as const) expect(css).toMatch(new RegExp(`\\.etoiles-${n} \\{\\s+background: ${couleurDe(n)}`));
  });
});
