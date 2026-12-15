import { createApp } from './app';
import { config } from './config';
import { connecterAvecReessai } from './db';

const app = createApp();

app.listen(config.port, () => {
  console.log(`[api] à l'écoute sur http://localhost:${config.port}/api/v1/health`);
});

// La connexion à MongoDB se fait en arrière-plan : l'API répond déjà à /health pendant ce temps.
void connecterAvecReessai(config.mongoUrl);
