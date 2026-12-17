/**
 * Importe le tracé d'une route depuis OpenStreetMap (via le serveur OSRM) ou depuis un fichier GeoJSON.
 *
 * Itinéraire calculé sur OpenStreetMap :
 *   npm run import-trace -- --route RN1 --classe RN --pk-debut 0 --pk-fin 25 \
 *     --depart 33.3549,10.5055 --arrivee 33.52,10.36 [--via 33.43,10.44]
 *
 * Fichier GeoJSON (une seule ligne, par exemple dessinée sur https://geojson.io) :
 *   npm run import-trace -- --route RN19 --classe RN --pk-debut 0 --pk-fin 18 --fichier data/rn19.geojson
 *
 * Positions au format latitude,longitude (copiées depuis Google Maps ou OpenStreetMap).
 * Vérifiez toujours le tracé obtenu : OSRM prend le chemin le plus rapide, ajoutez des --via si besoin.
 *
 * --a-blanc : calcule le tracé et l'écrit dans data/apercu/<route>.geojson (à glisser sur https://geojson.io)
 *   sans toucher à la base. --controle-pk 0.5 (répétable) affiche la position de ce PK et l'ajoute à l'aperçu comme repère.
 * Un tracé dont la longueur s'écarte de plus de 2 % des PK n'est jamais enregistré.
 */
import { CLASSES_ROUTE, type ClasseRoute, type LigneGeoJSON } from '@irap/shared';
import mongoose from 'mongoose';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { RACINE, config } from '../config';
import { longueurKm, positionDepuisPk } from '../geo/pk';
import { ECART_LONGUEUR_MAX, ecartLongueur, extraireLigne, lireLatLon, urlOsrm } from '../geo/trace';
import { Route } from '../models';

async function traceDepuisOsrm(depart: string, arrivee: string, vias: string[]): Promise<LigneGeoJSON> {
  const points = [depart, ...vias, arrivee].map(lireLatLon);
  const url = urlOsrm(points);
  console.log(`Calcul de l'itinéraire sur OpenStreetMap (OSRM)…\n  ${url}`);
  const reponse = await fetch(url, { headers: { 'User-Agent': 'irap-medenine (projet étudiant ISAMM)' } });
  if (!reponse.ok) throw new Error(`OSRM a répondu ${reponse.status}`);
  const donnees = (await reponse.json()) as { code: string; routes?: { geometry: unknown }[] };
  if (donnees.code !== 'Ok' || !donnees.routes?.[0]) throw new Error(`OSRM : aucun itinéraire (${donnees.code})`);
  return extraireLigne(donnees.routes[0].geometry);
}

/** « RN1 Gabès-Médenine » → « RN1_Gabes-Medenine » : un nom de fichier sûr sous Windows. */
function nomDeFichier(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_');
}

async function main() {
  const { values } = parseArgs({
    options: {
      route: { type: 'string' },
      classe: { type: 'string', default: 'RN' },
      'pk-debut': { type: 'string' },
      'pk-fin': { type: 'string' },
      depart: { type: 'string' },
      arrivee: { type: 'string' },
      via: { type: 'string', multiple: true, default: [] },
      fichier: { type: 'string' },
      'a-blanc': { type: 'boolean', default: false },
      'controle-pk': { type: 'string', multiple: true, default: [] },
    },
  });

  if (!values.route) throw new Error('Indiquez --route (ex. --route RN1)');
  if (!CLASSES_ROUTE.includes(values.classe as ClasseRoute)) throw new Error('--classe doit valoir RN, RR ou RL');

  let trace: LigneGeoJSON;
  if (values.fichier) {
    const chemin = path.resolve(RACINE, values.fichier);
    trace = extraireLigne(JSON.parse(await readFile(chemin, 'utf8')));
  } else if (values.depart && values.arrivee) {
    trace = await traceDepuisOsrm(values.depart, values.arrivee, values.via ?? []);
  } else {
    throw new Error('Indiquez soit --fichier, soit --depart et --arrivee');
  }

  const longueur = longueurKm(trace);
  console.log(`Tracé obtenu : ${trace.coordinates.length} points, ${longueur.toFixed(2)} km`);

  let existante: { pkDebut: number; pkFin: number } | null = null;
  if (!values['a-blanc']) {
    await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
    existante = await Route.findOne({ nom: values.route });
  }
  const pkDebut = values['pk-debut'] !== undefined ? Number(values['pk-debut']) : existante?.pkDebut;
  const pkFin =
    values['pk-fin'] !== undefined
      ? Number(values['pk-fin'])
      : (existante?.pkFin ?? (values['a-blanc'] ? undefined : Math.round(longueur * 1000) / 1000));
  if (pkDebut === undefined || pkFin === undefined || Number.isNaN(pkDebut) || Number.isNaN(pkFin)) {
    throw new Error('En mode --a-blanc, indiquez --pk-debut et --pk-fin');
  }

  const ecart = ecartLongueur(longueur, pkDebut, pkFin);
  console.log(
    `PK ${pkDebut} → ${pkFin} : ${(pkFin - pkDebut).toFixed(2)} km attendus, ${longueur.toFixed(2)} km mesurés, ` +
      `écart ${(ecart * 100).toFixed(2)} % (limite ${ECART_LONGUEUR_MAX * 100} %)`,
  );

  const reperes = (values['controle-pk'] ?? []).map((pk) => {
    const [lon, lat] = positionDepuisPk(trace, { pkDebut, pkFin }, Number(pk));
    console.log(`Repère : le PK ${pk} tombe en ${lat.toFixed(6)},${lon.toFixed(6)}`);
    return {
      type: 'Feature',
      properties: { repere: `PK ${pk}` },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    };
  });

  if (values['a-blanc']) {
    const dossier = path.join(RACINE, 'data', 'apercu');
    await mkdir(dossier, { recursive: true });
    const fichierApercu = path.join(dossier, `${nomDeFichier(values.route)}.geojson`);
    const ligne = { type: 'Feature', properties: { route: values.route, pkDebut, pkFin }, geometry: trace };
    await writeFile(fichierApercu, JSON.stringify({ type: 'FeatureCollection', features: [ligne, ...reperes] }), 'utf8');
    console.log(`À blanc : rien n'est enregistré. Aperçu écrit dans ${fichierApercu}`);
    console.log('Glissez ce fichier sur https://geojson.io pour contrôler le tracé.');
    if (ecart > ECART_LONGUEUR_MAX) process.exitCode = 1;
    return;
  }

  if (ecart > ECART_LONGUEUR_MAX) {
    throw new Error(
      `le tracé fait ${longueur.toFixed(2)} km pour des PK de ${pkDebut} à ${pkFin} ` +
        `(écart de ${(ecart * 100).toFixed(1)} %, limite ${ECART_LONGUEUR_MAX * 100} %). ` +
        `Rien n'est enregistré : vérifiez le départ, l'arrivée et les points --via.`,
    );
  }

  await Route.findOneAndUpdate(
    { nom: values.route },
    { $set: { nom: values.route, classe: values.classe, pkDebut, pkFin, trace } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );
  console.log(`Route « ${values.route} » enregistrée (PK ${pkDebut} à ${pkFin}).`);
  console.log('Contrôle conseillé : collez le tracé sur https://geojson.io pour le voir sur une carte.');
}

main()
  .catch((erreur) => {
    console.error(`Échec de l'import : ${(erreur as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
