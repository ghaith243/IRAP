import { config as chargerEnv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Racine du dépôt (apps/api/src → ../../..). */
export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

// Le fichier .env est à la racine du dépôt. Absent (Docker), les variables viennent de l'environnement.
chargerEnv({ path: path.join(RACINE, '.env'), quiet: true });

function texte(nom: string, defaut: string): string {
  const valeur = process.env[nom];
  return valeur && valeur.trim() !== '' ? valeur : defaut;
}

export const config = {
  port: Number(texte('PORT', '3000')),
  mongoUrl: texte('MONGO_URL', 'mongodb://localhost:27017/irap'),
  iaUrl: texte('IA_URL', 'http://localhost:8000'),
  photosDir: path.resolve(RACINE, texte('PHOTOS_DIR', './data/photos')),
  seedAdminEmail: texte('SEED_ADMIN_EMAIL', 'admin@irap.local'),
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? '',
};
