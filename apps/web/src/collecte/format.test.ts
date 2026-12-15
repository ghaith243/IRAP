import { describe, expect, it } from 'vitest';
import { msVersKmh, nombre, taille } from './format';

describe('nombre', () => {
  it('met la virgule française et « — » pour une valeur absente', () => {
    expect(nombre(12.345, 1)).toBe('12,3');
    expect(nombre(7.6)).toBe('8');
    expect(nombre(null)).toBe('—');
    expect(nombre(undefined)).toBe('—');
    expect(nombre(Number.NaN)).toBe('—');
  });
});

describe('msVersKmh', () => {
  it('convertit et garde null', () => {
    expect(msVersKmh(10)).toBeCloseTo(36);
    expect(msVersKmh(null)).toBeNull();
  });
});

describe('taille', () => {
  it('choisit Ko, Mo ou Go', () => {
    expect(taille(850 * 1024)).toBe('850 Ko');
    expect(taille(12.4 * 1024 ** 2)).toBe('12,4 Mo');
    expect(taille(1.5 * 1024 ** 3)).toBe('1,5 Go');
  });
});
