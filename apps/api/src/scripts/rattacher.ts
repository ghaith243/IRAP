/**
 * Refait le rattachement des photos aux segments de 100 m, pour toutes les campagnes (US-110) :
 *
 *   npm run rattacher
 *
 * À lancer après la mise à jour vers US-110 (photos déjà reçues), après « npm run import-trace » sur une route qui a
 * des campagnes, ou après un changement du paramètre collecte.distance_hors_itineraire_m.
 * Le script peut être relancé sans risque : il recalcule, sans toucher aux photos ni aux attributs.
 */
import mongoose from 'mongoose';
import { config } from '../config';
import { lireDistanceHorsItineraireM } from '../campagnes/reglages';
import { lireItineraire, rattacherCampagne } from '../campagnes/segments';
import { Campaign } from '../models';

async function main() {
  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const distanceMaxM = await lireDistanceHorsItineraireM();
  const campagnes = await Campaign.find().select('date sens').sort({ date: 1 }).lean();
  console.log(`${campagnes.length} campagne(s), photo hors itinéraire à plus de ${distanceMaxM} m du tracé`);
  for (const c of campagnes) {
    const nom = `Campagne du ${c.date.toLocaleDateString('fr-FR')} (${c.sens})`;
    const itineraire = await lireItineraire(c._id);
    if (!itineraire) {
      console.log(`  ${nom} : route introuvable, ignorée`);
      continue;
    }
    const r = await rattacherCampagne(itineraire, distanceMaxM);
    console.log(`  ${nom} : ${r.segments} segments, ${r.avecPhoto} avec photo ; ${r.photos} photo(s), dont ${r.horsItineraire} hors itinéraire`);
  }
}

main()
  .catch((erreur) => {
    console.error(`Échec du rattachement : ${(erreur as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
