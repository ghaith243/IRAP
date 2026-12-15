/** Lecture d'un fichier GeoJSON déposé dans l'écran « Nouvelle route » : mêmes règles que l'API et que import-trace. */
import { erreurLigne, extraireLigne, type LigneGeoJSON } from '@irap/shared';

export const TAILLE_MAX_OCTETS = 4 * 1024 * 1024;

export function lireGeoJson(texte: string): { ligne: LigneGeoJSON } | { erreur: string } {
  let contenu: unknown;
  try {
    contenu = JSON.parse(texte);
  } catch {
    return { erreur: 'Ce fichier n’est pas du JSON valide : déposez un fichier GeoJSON.' };
  }
  try {
    const ligne = extraireLigne(contenu);
    const probleme = erreurLigne(ligne);
    return probleme ? { erreur: probleme } : { ligne };
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : 'Tracé illisible' };
  }
}
