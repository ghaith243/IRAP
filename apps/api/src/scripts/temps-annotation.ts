/** Temps moyen d'annotation avec et sans pré-remplissage (IA-206) : npm run temps-annotation */
import mongoose from 'mongoose';
import { tempsAnnotation } from '../annotation/images';
import { config } from '../config';

async function main() {
  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const { avec, sans } = await tempsAnnotation();
  console.log(`Avec pré-annotation : ${avec.moyenneS ?? '—'} s par image (${avec.images} images)`);
  console.log(`Sans pré-annotation : ${sans.moyenneS ?? '—'} s par image (${sans.images} images)`);
}

main()
  .catch((erreur: Error) => {
    console.error(`Échec : ${erreur.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());