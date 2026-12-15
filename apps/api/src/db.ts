import mongoose from 'mongoose';

// Sans base, les requêtes échouent tout de suite au lieu d'attendre indéfiniment.
mongoose.set('bufferCommands', false);

export function baseConnectee(): boolean {
  return mongoose.connection.readyState === 1;
}

/** Se connecte à MongoDB et réessaie toutes les 5 s tant que la base ne répond pas. */
export async function connecterAvecReessai(url: string): Promise<void> {
  for (;;) {
    try {
      await mongoose.connect(url, { serverSelectionTimeoutMS: 5000 });
      console.log(`[db] connecté à ${url.replace(/\/\/[^@]*@/, '//***@')}`);
      return;
    } catch (erreur) {
      console.warn(`[db] MongoDB injoignable (${(erreur as Error).message}). Nouvel essai dans 5 s…`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
