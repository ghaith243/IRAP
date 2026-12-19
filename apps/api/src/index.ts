import { createApp, verifierIA } from './app';
import { lireConfigAuth } from './auth/configuration';
import { config } from './config';
import { connecterAvecReessai } from './db';
import { creerTacheAnalyse } from './ia/analyse';
import { clientIA } from './ia/client';

// Sans JWT_SECRET valide, l'API ne démarre pas : mieux vaut s'arrêter que signer des sessions avec une clé faible.
let auth;
try {
  auth = lireConfigAuth();
} catch (erreur) {
  console.error(`[api] Démarrage refusé : ${(erreur as Error).message}`);
  process.exit(1);
}

const analyse = creerTacheAnalyse(clientIA(config.iaUrl), config.photosDir);
const app = createApp(auth, { verifierIA, surPhotoRecue: () => void analyse.reveiller() });

app.listen(config.port, () => {
  console.log(`[api] à l'écoute sur http://localhost:${config.port}/api/v1/health`);
});

// La connexion à MongoDB se fait en arrière-plan : l'API répond déjà à /health pendant ce temps.
// Dès qu'elle est prête, l'IA analyse les photos restées en attente.
void connecterAvecReessai(config.mongoUrl).then(() => {
  analyse.demarrer();
  return analyse.reveiller();
});
