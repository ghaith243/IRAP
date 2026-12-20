/** MongoDB 7.0 en mémoire pour les tests (mongodb-memory-server, sans Docker). */
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

export const VERSION_MONGODB = '7.0.14';
/** Le premier lancement télécharge le binaire MongoDB (~100 Mo) : il est mis en cache ensuite. */
export const DELAI_DEMARRAGE_MS = 300_000;

let serveur: MongoMemoryServer | undefined;

/**
 * Les fichiers de test démarrent chacun leur MongoDB, en même temps : deux d'entre eux choisissent parfois le même port
 * libre, et le second échoue (« Port already in use »). Il recommence alors avec un autre port.
 */
const ESSAIS_MAX = 4;

async function creerServeur(essai = 1): Promise<MongoMemoryServer> {
  try {
    return await MongoMemoryServer.create({ binary: { version: VERSION_MONGODB } });
  } catch (erreur) {
    if (essai >= ESSAIS_MAX || !/already in use/i.test((erreur as Error).message)) throw erreur;
    return creerServeur(essai + 1);
  }
}

export async function demarrerBaseDeTest(): Promise<void> {
  serveur = await creerServeur();
  await mongoose.connect(serveur.getUri('irap-test'));
}

export async function arreterBaseDeTest(): Promise<void> {
  await mongoose.disconnect();
  await serveur?.stop();
}

/** Vide toutes les collections entre deux tests. */
export async function viderBase(): Promise<void> {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}
