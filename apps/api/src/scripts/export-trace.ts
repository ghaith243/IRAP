/**
 * Exporte le tracé d'une route en base vers un fichier GeoJSON (une Feature LineString).
 *
 *   npm run export-trace -- --route "RN19" --sortie docs/traces/RN19.geojson
 *
 * Le fichier se réimporte avec : npm run import-trace -- --route … --classe … --pk-debut … --pk-fin … --fichier <fichier>
 */
import mongoose from 'mongoose';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { RACINE, config } from '../config';
import { longueurKm } from '../geo/pk';
import { versFeature } from '../geo/trace';
import { Route } from '../models';

async function main() {
  const { values } = parseArgs({ options: { route: { type: 'string' }, sortie: { type: 'string' } } });
  if (!values.route || !values.sortie) throw new Error('Indiquez --route et --sortie (ex. --sortie docs/traces/RN19.geojson)');

  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const route = await Route.findOne({ nom: values.route }).lean();
  if (!route) throw new Error(`Route « ${values.route} » introuvable en base`);

  const trace = { type: 'LineString' as const, coordinates: route.trace.coordinates as unknown as [number, number][] };
  const feature = versFeature({ nom: route.nom, classe: route.classe, pkDebut: route.pkDebut, pkFin: route.pkFin, trace }, longueurKm(trace));

  const chemin = path.resolve(RACINE, values.sortie);
  await mkdir(path.dirname(chemin), { recursive: true });
  await writeFile(chemin, JSON.stringify(feature, null, 2) + '\n', 'utf8');
  console.log(`Route « ${route.nom} » exportée : ${chemin} (${trace.coordinates.length} points, ${feature.properties.longueurKm} km)`);
}

main()
  .catch((erreur) => {
    console.error(`Échec de l'export : ${(erreur as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
