/**
 * Vérifie le tracé d'une route en base contre les voies OpenStreetMap (TS-04).
 *
 *   npm run verifier-trace -- --route RN19 --ref RN19 [--ref RN1-RN19]
 *
 * --ref : valeur EXACTE du tag ref dans OSM (RN1, RN 1, RN1-RN19…), répétable.
 * Un seul appel à Overpass (https://overpass-api.de), avec un User-Agent qui identifie le projet.
 * Code de sortie 1 si moins de 95 % des points sont à moins de 30 m d'une voie, ou si l'écart de longueur dépasse 2 %.
 */
import mongoose from 'mongoose';
import { parseArgs } from 'node:util';
import { config } from '../config';
import { longueurKm } from '../geo/pk';
import { PART_MIN, SEUIL_VOIE_M, analyserTrace, comparerLongueur, requeteOverpass, voiesDepuisOverpass } from '../geo/verification';
import { Route } from '../models';

const URL_OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';

async function main() {
  const { values } = parseArgs({ options: { route: { type: 'string' }, ref: { type: 'string', multiple: true, default: [] } } });
  if (!values.route || !values.ref?.length) throw new Error('Indiquez --route et au moins un --ref (ex. --route RN19 --ref RN19)');

  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const route = await Route.findOne({ nom: values.route }).lean();
  if (!route) throw new Error(`Route « ${values.route} » introuvable en base`);
  const trace = { type: 'LineString' as const, coordinates: route.trace.coordinates as unknown as [number, number][] };

  console.log(`Téléchargement des voies OSM ref = ${values.ref.join(' ou ')} autour du tracé (Overpass)…`);
  const reponse = await fetch(URL_OVERPASS, {
    method: 'POST',
    headers: { 'User-Agent': 'irap-medenine (projet étudiant ISAMM, vérification des tracés TS-04)', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(requeteOverpass(values.ref, trace)),
  });
  if (!reponse.ok) throw new Error(`Overpass a répondu ${reponse.status} : réessayez plus tard, sans boucle de requêtes`);
  const voies = voiesDepuisOverpass(await reponse.json());
  if (voies.length === 0) throw new Error('Aucune voie OSM avec cette ref autour du tracé : vérifiez la valeur exacte du tag ref');

  const analyse = analyserTrace(trace, route.pkDebut, voies);
  const longueur = comparerLongueur(longueurKm(trace), route.pkDebut, route.pkFin);

  console.log(`\nRoute « ${route.nom} » (PK ${route.pkDebut} → ${route.pkFin}), ${voies.length} voies OSM`);
  console.log(`Longueur : ${longueur.mesureKm.toFixed(2)} km pour ${longueur.attenduKm.toFixed(2)} km attendus, écart ${(longueur.ecart * 100).toFixed(2)} % → ${longueur.ok ? 'OK' : 'TROP GRAND'}`);
  const partOk = analyse.part >= PART_MIN;
  console.log(`Points à moins de ${SEUIL_VOIE_M} m d'une voie : ${analyse.nbProches}/${analyse.nbPoints} = ${(analyse.part * 100).toFixed(1)} % → ${partOk ? 'OK' : `INSUFFISANT (minimum ${PART_MIN * 100} %)`}`);
  if (analyse.portions.length === 0) console.log('Aucune portion écartée.');
  else {
    console.log('Portions écartées :');
    for (const p of analyse.portions) console.log(`  PK ${p.pkDebut} → ${p.pkFin} (${p.nbPoints} points, jusqu'à ${p.ecartMaxM} m)`);
  }
  if (!partOk || !longueur.ok) process.exitCode = 1;
}

main()
  .catch((erreur) => {
    console.error(`Échec de la vérification : ${(erreur as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
