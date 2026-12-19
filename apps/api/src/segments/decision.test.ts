import { ATTRIBUTS, CODES_ATTRIBUTS } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { lireDecision } from './decision';

const version = '2026-12-20T08:00:00.000Z';
const attributs = Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, ATTRIBUTS[nom].valeurs[0]]));

describe('lireDecision', () => {
  it('accepte les 8 attributs, ou un rejet sans attribut', () => {
    expect(lireDecision({ decision: 'valider', version, attributs, dureeS: 12.5 })).toEqual({ decision: { decision: 'valider', version, attributs, dureeS: 12.5 } });
    expect(lireDecision({ decision: 'rejeter', version })).toEqual({ decision: { decision: 'rejeter', version } });
  });

  it('refuse une valeur hors liste, un attribut manquant ou inconnu, en nommant chacun', () => {
    const sans = { ...attributs };
    delete sans.voies;
    const r = lireDecision({ decision: 'valider', version, attributs: { ...sans, glissiere: 'peut-etre', couleur: 'bleu' } });
    expect('champs' in r && Object.keys(r.champs).sort()).toEqual(['couleur', 'glissiere', 'voies']);
  });

  it('refuse une décision inconnue, une version absente, une durée négative et un corps vide', () => {
    expect(lireDecision({ decision: 'oui', version })).toHaveProperty('champs.decision');
    expect(lireDecision({ decision: 'rejeter' })).toHaveProperty('champs.version');
    expect(lireDecision({ decision: 'rejeter', version, dureeS: -1 })).toHaveProperty('champs.dureeS');
    expect(lireDecision(undefined)).toHaveProperty('champs.decision');
  });
});
