import { describe, expect, it } from 'vitest';
import { nombre } from './format';

describe('nombre', () => {
  it('met une virgule et arrondit', () => {
    expect(nombre(12.345, 1)).toBe('12,3');
    expect(nombre(10)).toBe('10');
    expect(nombre(0.5, 3)).toBe('0,500');
  });
  it('rend un tiret pour une valeur absente', () => {
    expect(nombre(null)).toBe('—');
    expect(nombre(undefined)).toBe('—');
    expect(nombre(Number.NaN)).toBe('—');
  });
});
