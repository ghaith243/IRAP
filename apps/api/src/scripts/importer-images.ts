/**
 * Importe les images extraites des vidéos (ml/extraire_images.py) pour les annoter (IA-201) :
 *
 *   npm run importer-images
 *   npm run importer-images -- --dossier data/autre
 *
 * Peut être relancé sans risque : une image déjà importée garde son annotation.
 */
import mongoose from 'mongoose';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { importerImages } from '../annotation/images';
import { RACINE, config } from '../config';

async function main() {
  const { values } = parseArgs({ options: { dossier: { type: 'string', default: 'data/images' } } });
  const dossier = path.resolve(RACINE, values.dossier);
  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const { nouvelles, dejaLa } = await importerImages(dossier, config.photosDir);
  console.log(`${dossier} : ${nouvelles} image(s) importée(s), ${dejaLa} déjà là`);
}

main()
  .catch((erreur: NodeJS.ErrnoException) => {
    console.error(`Échec de l'import : ${erreur.code === 'ENOENT' ? `dossier ou fichier introuvable (${erreur.path})` : erreur.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
