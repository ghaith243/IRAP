/**
 * Prépare le jeu fictif d'accidents et de TMJA (US-412) :
 *
 *   npm run jeu-fictif                       (route « RN1 (démo) »)
 *   npm run jeu-fictif -- "Nom de la route"
 *
 * 1. écrit data/fictif/accidents_fictifs.csv (environ 300 accidents de 2017 à 2021, plus quelques erreurs volontaires),
 *    à importer dans Accidents → Importer un fichier, en cochant « Ce sont des données fictives » ;
 * 2. enregistre des TMJA fictifs sur la route (source « fictif »), en remplaçant les TMJA fictifs précédents.
 * Reproductible : relancer le script donne le même fichier et les mêmes TMJA. Les données réelles ne sont pas touchées.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { RACINE, config } from '../config';
import { Route, Trafic } from '../models';
import { ERREURS_VOLONTAIRES, csvJeuFictif, genererTrafic } from './fictif';

async function main() {
  const nom = process.argv[2] ?? 'RN1 (démo)';
  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const route = await Route.findOne({ nom }).select('nom pkDebut pkFin').lean();
  if (!route) throw new Error(`route « ${nom} » introuvable (le nom doit être exactement celui de la liste des routes)`);
  const options = { route: { nom: route.nom, pkDebut: route.pkDebut, pkFin: route.pkFin } };

  const { csv, valides, erreurs } = csvJeuFictif(options);
  const dossier = path.resolve(RACINE, 'data/fictif');
  await mkdir(dossier, { recursive: true });
  const fichier = path.join(dossier, 'accidents_fictifs.csv');
  await writeFile(fichier, csv, 'utf8');
  console.log(`${valides} accidents fictifs et ${erreurs} lignes en erreur volontaire écrits dans ${fichier}`);
  console.log(`  erreurs volontaires : ${ERREURS_VOLONTAIRES.join(', ')}`);

  const supprimes = await Trafic.deleteMany({ route: route._id, source: 'fictif' });
  // Une seule mesure par route, portion et année (US-403) : un TMJA saisi à la main garde la priorité.
  const trafic = [];
  for (const t of genererTrafic(options)) {
    if (await Trafic.exists({ route: route._id, annee: t.annee, pkDebut: t.pkDebut, pkFin: t.pkFin })) {
      console.log(`  TMJA fictif de ${t.annee} (${t.pkDebut === null ? 'toute la route' : 'portion'}) non ajouté : un TMJA saisi existe déjà`);
    } else trafic.push(t);
  }
  await Trafic.insertMany(trafic.map((t) => ({ ...t, route: route._id, source: 'fictif' })));
  console.log(`${trafic.length} TMJA fictif(s) enregistré(s) sur « ${route.nom} » (${supprimes.deletedCount} ancien(s) TMJA fictif(s) remplacé(s))`);
  console.log('Importez maintenant le fichier dans Accidents → Importer un fichier, en cochant « Ce sont des données fictives ».');
}

main()
  .catch((erreur) => {
    console.error(`Échec du jeu fictif : ${(erreur as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
