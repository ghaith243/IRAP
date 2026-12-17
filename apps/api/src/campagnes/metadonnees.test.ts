import { describe, expect, it } from 'vitest';
import { estJpeg, lireMetadonnees } from './metadonnees';

const base = {
  clientId: '3F2504E0-4F89-41D3-9A0C-0305E82C3301',
  campagne: 'c1',
  route: 'r1',
  lat: 33.35,
  lon: 10.5,
  precisionM: 4.2,
  capDeg: 92,
  vitesseKmh: 50,
  prisLe: '2026-12-20T08:00:00.000Z',
};
const lire = (extra: Record<string, unknown> = {}) => lireMetadonnees(JSON.stringify({ ...base, ...extra }), 'c1');

describe('lireMetadonnees', () => {
  it('accepte les métadonnées du téléphone, cap et vitesse absents compris', () => {
    expect(lire()).toEqual({
      donnees: { clientId: base.clientId.toLowerCase(), lat: 33.35, lon: 10.5, precisionM: 4.2, capDeg: 92, vitesseKmh: 50, prisLe: new Date(base.prisLe) },
    });
    expect(lire({ capDeg: null, vitesseKmh: null })).toMatchObject({ donnees: { capDeg: null, vitesseKmh: null } });
  });

  it.each([
    ['clientId', '../../etc/passwd'],
    ['clientId', undefined],
    ['campagne', 'c2'],
    ['lat', 91],
    ['lon', '10.5'],
    ['precisionM', -1],
    ['capDeg', 400],
    ['vitesseKmh', -5],
    ['prisLe', 'hier'],
    ['prisLe', '2026-13-45T00:00:00Z'],
  ])('refuse %s = %s', (champ, valeur) => {
    const r = lire({ [champ]: valeur });
    expect('champs' in r && Object.keys(r.champs)).toEqual([champ]);
  });

  it('refuse un texte qui n’est pas un objet JSON', () => {
    for (const texte of [undefined, '', 'abc', '[]', 'null', '12']) expect(lireMetadonnees(texte, 'c1')).toHaveProperty('champs.metadonnees');
  });
});

describe('estJpeg', () => {
  it('reconnaît un JPEG à ses premiers octets', () => {
    expect(estJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(estJpeg(Buffer.from('<html>'))).toBe(false);
    expect(estJpeg(Buffer.alloc(0))).toBe(false);
    expect(estJpeg(undefined)).toBe(false);
  });
});
