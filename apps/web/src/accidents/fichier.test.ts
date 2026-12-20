import { describe, expect, it } from 'vitest';
import { decoderTexte, lireFichierCsv } from './fichier';

describe('decoderTexte', () => {
  it('lit l’UTF-8 et le Windows-1252 d’Excel', () => {
    expect(decoderTexte(new TextEncoder().encode('décès'))).toBe('décès');
    expect(decoderTexte(Uint8Array.from([0x64, 0xe9, 0x63, 0xe8, 0x73]))).toBe('décès');
  });
});

describe('lireFichierCsv', () => {
  it('refuse un classeur Excel et un fichier trop gros, en disant quoi faire', async () => {
    expect(await lireFichierCsv(new File([Uint8Array.from([0x50, 0x4b, 3, 4])], 'a.xlsx'))).toHaveProperty('erreur', expect.stringContaining('CSV'));
    expect(await lireFichierCsv(new File([new Uint8Array(800_001)], 'a.csv'))).toHaveProperty('erreur', expect.stringContaining('trop gros'));
    expect(await lireFichierCsv(new File(['date;pk'], 'a.csv'))).toEqual({ csv: 'date;pk' });
  });
});
