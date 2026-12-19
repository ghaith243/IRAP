import { describe, expect, it } from 'vitest';
import { trierPhotos } from './photos';

const p = (nom: string, pk: number | null, heure: string) => ({ nom, pk, prisLe: `2026-12-20T${heure}:00.000Z` });
const photos = [p('hors2', null, '08:09'), p('b', 1.2, '08:02'), p('hors1', null, '08:01'), p('c', 3, '08:00'), p('a2', 0.5, '08:05'), p('a1', 0.5, '08:04')];
const noms = (sens: 'aller' | 'retour') => trierPhotos(photos, sens).map((x) => x.nom);

describe('trierPhotos', () => {
  it('suit la route dans le sens de la campagne, puis l’heure ; les photos hors itinéraire à la fin', () => {
    expect(noms('aller')).toEqual(['a1', 'a2', 'b', 'c', 'hors1', 'hors2']);
    expect(noms('retour')).toEqual(['c', 'b', 'a1', 'a2', 'hors1', 'hors2']);
  });

  it('ne modifie pas la liste reçue', () => {
    trierPhotos(photos, 'aller');
    expect(photos[0]!.nom).toBe('hors2');
  });
});
