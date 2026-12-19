/**
 * Remplit la base avec les données de démonstration (TS-02).
 * Lancement : npm run seed   (MongoDB doit tourner, voir README)
 * Le script peut être relancé : il met à jour au lieu de dupliquer,
 * et ne touche pas aux paramètres déjà modifiés par l'administrateur.
 */
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { config } from '../config';
import { assurerSegments, lireItineraire } from '../campagnes/segments';
import { Campaign, Parametre, Route, User } from '../models';
import { construireDemo } from './demo';

async function main() {
  const motDePasse = config.seedAdminPassword;
  if (!motDePasse || motDePasse === 'remplacez-moi' || motDePasse.length < 8) {
    throw new Error(
      'Choisissez un mot de passe d’au moins 8 caractères dans SEED_ADMIN_PASSWORD (fichier .env).',
    );
  }

  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  const demo = construireDemo(config.seedAdminEmail);
  const hache = await bcrypt.hash(motDePasse, 10);

  for (const u of demo.utilisateurs) {
    await User.updateOne(
      { email: u.email },
      {
        // Le seed fixe le mot de passe : pas de changement à imposer, et les anciennes sessions tombent.
        $set: { nom: u.nom, roles: u.roles, actif: true, motDePasseHache: hache, doitChangerMotDePasse: false },
        $inc: { versionJeton: 1 },
      },
      { upsert: true, runValidators: true },
    );
  }

  const route = await Route.findOneAndUpdate({ nom: demo.route.nom }, { $set: demo.route }, {
    upsert: true,
    returnDocument: 'after',
    runValidators: true,
  });

  let parametresCrees = 0;
  for (const p of demo.parametres) {
    const r = await Parametre.updateOne({ cle: p.cle }, { $setOnInsert: { valeur: p.valeur } }, { upsert: true });
    parametresCrees += r.upsertedCount;
  }

  const collecteur = await User.findOne({ email: 'collecteur@irap.local' });
  if (!collecteur) throw new Error('Collecteur de démo introuvable');

  const campagne =
    (await Campaign.findOne({ route: route._id, vehicule: demo.campagne.vehicule })) ??
    (await Campaign.create({ ...demo.campagne, route: route._id, collecteur: collecteur._id }));

  // Les segments existants sont gardés : des photos y sont peut-être déjà rattachées.
  const itineraire = await lireItineraire(campagne._id);
  if (!itineraire) throw new Error('Campagne de démo introuvable');
  const segments = await assurerSegments(itineraire);

  console.log('Base remplie :');
  console.log(`  ${demo.utilisateurs.length} comptes (mot de passe : celui de SEED_ADMIN_PASSWORD)`);
  for (const u of demo.utilisateurs) console.log(`    - ${u.email} (${u.roles.join(', ')})`);
  console.log(`  route « ${route.nom} », PK ${route.pkDebut} à ${route.pkFin}, ${route.troncons.length} tronçons`);
  console.log(`  ${parametresCrees} paramètres créés (${demo.parametres.length - parametresCrees} déjà présents, conservés)`);
  console.log(`  1 campagne de démo et ${segments} segments de 100 m`);
  console.log('Attention : le tracé de la route de démo est approximatif.');
}

main()
  .catch((erreur) => {
    console.error(`Échec du remplissage : ${(erreur as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
