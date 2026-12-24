import { describe, expect, it } from 'vitest';
import { appliquerContreMesures, contreMesuresUtiles } from './simulation';

const route = {
  glissiere: 'absente',
  obstacle: 'lt_5m',
  accotement: 'absent',
  separation: 'marquage_efface',
  intersection: 't_ou_x',
  trottoir: 'absent',
  pietons_cyclistes: 'non',
  voies: '1',
};

describe('contre-mesures (US-308)', () => {
  it('change les attributs visés sans toucher à l’original', () => {
    const copie = appliquerContreMesures(route, ['glissiere', 'giratoire']);
    expect(copie).toMatchObject({ glissiere: 'presente', intersection: 'giratoire', accotement: 'absent' });
    expect(route.glissiere).toBe('absente');
  });

  it('un terre-plein l’emporte sur un marquage refait', () => {
    expect(appliquerContreMesures(route, ['marquage', 'terre_plein']).separation).toBe('terre_plein');
  });

  it('ne propose pas ce qui existe déjà', () => {
    expect(contreMesuresUtiles({ ...route, glissiere: 'presente', intersection: 'aucune' })).toEqual(['accotement', 'terre_plein', 'marquage', 'trottoir']);
  });
});
