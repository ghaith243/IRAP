/** Lecture d'un fichier CSV choisi par l'administrateur (US-401). */
import { TAILLE_MAX_CSV } from '@irap/shared';

/** Excel sous Windows enregistre souvent le CSV en Windows-1252 : sans cela, « décès » deviendrait illisible. */
export function decoderTexte(octets: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder('windows-1252').decode(octets);
  }
}

export async function lireFichierCsv(fichier: File): Promise<{ csv: string } | { erreur: string }> {
  if (fichier.size > TAILLE_MAX_CSV) return { erreur: 'Ce fichier est trop gros (800 Ko au plus) : découpez-le en plusieurs fichiers.' };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  // Un classeur Excel est une archive ZIP : ses deux premiers octets sont « PK ».
  if (octets[0] === 0x50 && octets[1] === 0x4b) {
    return { erreur: 'C’est un classeur Excel : enregistrez-le d’abord au format CSV (Fichier, Enregistrer sous, CSV).' };
  }
  return { csv: decoderTexte(octets) };
}
