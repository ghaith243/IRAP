/**
 * Charge les propositions de ml/preannoter.py pour l'écran d'annotation (IA-206).
 *
 *   npm run importer-preannotations
 *   npm run importer-preannotations -- --exclure-trajet rn1_soir --exclure-trajet rn19_matin
 *
 * Excluez les trajets du jeu de test : leur annotation ne doit pas être influencée par un modèle.
 */
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { importerPropositions } from '../annotation/images';
import { RACINE, config } from '../config';

async function main() {
  const { values } = parseArgs({
    options: { fichier: { type: 'string', default: 'data/preannotations.csv' }, 'exclure-trajet': { type: 'string', multiple: true, default: [] } },
  });
  const csv = await readFile(path.resolve(RACINE, values.fichier), 'utf8');
  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const { images, ignorees } = await importerPropositions(csv, values['exclure-trajet']);
  console.log(`${images} image(s) pré-remplie(s), ${ignorees} ligne(s) ignorée(s)`);
}

main()
  .catch((erreur: Error) => {
    console.error(`Échec : ${erreur.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());