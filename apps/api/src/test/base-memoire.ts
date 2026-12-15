/** MongoDB 7.0 en mémoire pour les tests (mongodb-memory-server, sans Docker). */
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

export const VERSION_MONGODB = '7.0.14';
/** Le premier lancement télécharge le binaire MongoDB (~100 Mo) : il est mis en cache ensuite. */
export const DELAI_DEMARRAGE_MS = 300_000;

let serveur: MongoMemoryServer | undefined;

export async function demarrerBaseDeTest(): Promise<void> {
  serveur = await MongoMemoryServer.create({ binary: { version: VERSION_MONGODB } });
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
