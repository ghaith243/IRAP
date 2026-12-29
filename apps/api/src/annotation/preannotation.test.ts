/** Propositions de modèles pré-entraînés et temps d'annotation (IA-206). */
import { ATTRIBUTS, CODES_ATTRIBUTS } from '@irap/shared';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ImageEntrainement } from '../models';
import { DELAI_DEMARRAGE_MS, arreterBaseDeTest, demarrerBaseDeTest, viderBase } from '../test/base-memoire';
import { enregistrerAnnotation, importerPropositions, prochaineImage, tempsAnnotation } from './images';

beforeAll(demarrerBaseDeTest, DELAI_DEMARRAGE_MS);
afterAll(arreterBaseDeTest);
beforeEach(viderBase);

const CSV = `fichier,${CODES_ATTRIBUTS.join(',')}\na_00001.jpg,presente,,,,,absent,non,\nb_00001.jpg,absente,,,,,absent,non,\n`;
const attributs = Object.fromEntries(CODES_ATTRIBUTS.map((n) => [n, ATTRIBUTS[n].valeurs[0]])) as never;
const qui = new mongoose.Types.ObjectId();

describe('pré-annotation (IA-206)', () => {
  it('ne montre les propositions que sur demande, et jamais pour un trajet exclu', async () => {
    await ImageEntrainement.create([{ fichier: 'a_00001.jpg' }, { fichier: 'b_00001.jpg' }]);
    expect(await importerPropositions(CSV, ['b'])).toEqual({ images: 1, ignorees: 1 });
    expect((await prochaineImage(qui))!.propositions).toBeUndefined();
    expect((await prochaineImage(qui, new Date(), true))!.propositions).toEqual({ glissiere: 'presente', trottoir: 'absent', pietons_cyclistes: 'non' });
    expect((await ImageEntrainement.findOne({ fichier: 'b_00001.jpg' }).lean())!.propositions).toEqual([]);
  });

  it('compare les temps avec et sans', async () => {
    const [a, b] = await ImageEntrainement.create([{ fichier: 'a_00001.jpg' }, { fichier: 'b_00001.jpg' }]);
    await enregistrerAnnotation(String(a!._id), { decision: 'annoter', attributs, dureeS: 10, preAnnotee: true }, qui);
    await enregistrerAnnotation(String(b!._id), { decision: 'annoter', attributs, dureeS: 30 }, qui);
    expect(await tempsAnnotation()).toEqual({ avec: { images: 1, moyenneS: 10 }, sans: { images: 1, moyenneS: 30 } });
  });
});