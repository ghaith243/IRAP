import { ATTRIBUTS, CODES_ATTRIBUTS } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { lireAnnotation } from './corps';

const attributs = Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, ATTRIBUTS[nom].valeurs[0]]));

describe('lireAnnotation', () => {
  it('accepte 8 attributs, ou une image écartée', () => {
    expect(lireAnnotation({ decision: 'annoter', attributs, dureeS: 12 })).toEqual({ annotation: { decision: 'annoter', attributs, dureeS: 12 } });
    expect(lireAnnotation({ decision: 'ecarter' })).toEqual({ annotation: { decision: 'ecarter' } });
  });

  it('les 8 attributs sont obligatoires', () => {
    const r = lireAnnotation({ decision: 'annoter', attributs: { ...attributs, trottoir: undefined, voies: '5' }, dureeS: -1 });
    expect('champs' in r && Object.keys(r.champs).sort()).toEqual(['dureeS', 'trottoir', 'voies']);
    expect(lireAnnotation({})).toHaveProperty('champs.decision');
  });
});
