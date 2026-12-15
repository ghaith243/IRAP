import { createApp } from './app';
import { lireConfigAuth } from './auth/configuration';
import { config } from './config';
import { connecterAvecReessai } from './db';

// Sans JWT_SECRET valide, l'API ne démarre pas : mieux vaut s'arrêter que signer des sessions avec une clé faible.
let auth;
try {
  auth = lireConfigAuth();
} catch (erreur) {
  console.error(`[api] Démarrage refusé : ${(erreur as Error).message}`);
  process.exit(1);
}

const app = createApp(auth);

app.listen(config.port, () => {
  console.log(`[api] à l'écoute sur http://localhost:${config.port}/api/v1/health`);
});

// La connexion à MongoDB se fait en arrière-plan : l'API répond déjà à /health pendant ce temps.
void connecterAvecReessai(config.mongoUrl);
