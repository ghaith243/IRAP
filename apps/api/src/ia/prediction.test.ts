import { CODES_ATTRIBUTS } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { PredictionInvalide, lirePrediction, proposerPourSegment, type Proposition } from './prediction';

/** L'exemple de la conception. */
const exemple = () => ({
  modelVersion: 'effnet-b0-v1',
  attributes: {
    glissiere: { value: 'absente', confidence: 0.93 },
    obstacle: { value: 'lt_5m', confidence: 0.54 },
    accotement: { value: 'etroit', confidence: 0.61 },
    separation: { value: 'marquage_visible', confidence: 0.86 },
    intersection: { value: 'aucune', confidence: 0.97 },
    trottoir: { value: 'absent', confidence: 0.89 },
    pietons_cyclistes: { value: 'non', confidence: 0.97 },
    voies: { value: '2_plus', confidence: 0.98 },
  } as Record<string, unknown>,
});

describe('lirePrediction', () => {
  it('lit les 8 attributs et la version du modèle', () => {
    const p = lirePrediction(exemple());
    expect(p.versionModele).toBe('effnet-b0-v1');
    expect(p.propositions.map((x) => x.nom)).toEqual(CODES_ATTRIBUTS);
    expect(p.propositions[1]).toEqual({ nom: 'obstacle', valeur: 'lt_5m', confiance: 0.54 });
  });

  it.each([
    ['une valeur hors liste', { obstacle: { value: 'moins_de_5m', confidence: 0.9 } }],
    ['la valeur d’un autre attribut', { trottoir: { value: 'large', confidence: 0.9 } }],
    ['un attribut absent', { voies: undefined }],
    ['un attribut inconnu', { panneau: { value: 'oui', confidence: 0.9 } }],
    ['une confiance hors de 0 à 1', { voies: { value: '1', confidence: 1.2 } }],
    ['une confiance qui n’est pas un nombre', { voies: { value: '1', confidence: '0.9' } }],
  ])('refuse toute la réponse pour %s', (_nom, modification) => {
    const reponse = exemple();
    Object.assign(reponse.attributes, modification);
    expect(() => lirePrediction(reponse)).toThrow(PredictionInvalide);
  });

  it('refuse une réponse qui n’a pas la bonne forme', () => {
    for (const r of [null, 'texte', [], {}, { attributes: exemple().attributes }, { modelVersion: 'v1' }]) {
      expect(() => lirePrediction(r)).toThrow(PredictionInvalide);
    }
  });
});

describe('proposerPourSegment', () => {
  const p = (valeur: string, confiance: number): Proposition[] => [{ nom: 'accotement', valeur, confiance }];

  it('une seule photo : sa valeur et sa confiance', () => {
    expect(proposerPourSegment([p('large', 0.93)])).toEqual(p('large', 0.93));
    expect(proposerPourSegment([])).toEqual([]);
  });

  it('plusieurs photos d’accord : la moyenne des confiances', () => {
    expect(proposerPourSegment([p('large', 0.9), p('large', 0.7)])).toEqual(p('large', 0.8));
  });

  it('photos en désaccord : la valeur la plus soutenue, avec une confiance basse pour être contrôlée', () => {
    expect(proposerPourSegment([p('large', 0.95), p('absent', 0.9)])).toEqual(p('large', 0.475));
    expect(proposerPourSegment([p('large', 0.95), p('absent', 0.6), p('absent', 0.6)])).toEqual(p('absent', 0.4));
  });
});
