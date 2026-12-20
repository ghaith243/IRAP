/** Couleurs et légende de la carte des étoiles, sans React (US-303). */
import type { CategorieUsagers, ProprietesEtoiles } from '@irap/shared';

export type Niveau = 1 | 2 | 3 | 4 | 5 | 'na' | 'incomplet';

/** Couleurs du rapport de l'ONSR ; les mêmes que .etoiles-1 à .etoiles-5 dans styles.css. */
export const NIVEAUX: readonly { niveau: Niveau; couleur: string; libelle: string }[] = [
  { niveau: 5, couleur: '#1e7a3c', libelle: '5 étoiles' },
  { niveau: 4, couleur: '#ffd93b', libelle: '4 étoiles' },
  { niveau: 3, couleur: '#f5921e', libelle: '3 étoiles' },
  { niveau: 2, couleur: '#c4281b', libelle: '2 étoiles' },
  { niveau: 1, couleur: '#111111', libelle: '1 étoile' },
  { niveau: 'na', couleur: '#8a949e', libelle: 'Non applicable' },
  { niveau: 'incomplet', couleur: '#5b7fa6', libelle: 'Incomplet' },
];

export function niveauDe(p: Pick<ProprietesEtoiles, 'etoiles'>, categorie: CategorieUsagers): Niveau {
  if (p.etoiles === null) return 'incomplet';
  return (p.etoiles[categorie] as Niveau | null) ?? 'na';
}

export const couleurDe = (niveau: Niveau) => NIVEAUX.find((n) => n.niveau === niveau)!.couleur;
export const libelleDe = (niveau: Niveau) => NIVEAUX.find((n) => n.niveau === niveau)!.libelle;

/** Nombre de segments de chaque niveau, pour la légende. */
export function compterNiveaux(segments: readonly Pick<ProprietesEtoiles, 'etoiles'>[], categorie: CategorieUsagers): Map<Niveau, number> {
  const comptes = new Map<Niveau, number>(NIVEAUX.map((n) => [n.niveau, 0]));
  for (const s of segments) {
    const n = niveauDe(s, categorie);
    comptes.set(n, comptes.get(n)! + 1);
  }
  return comptes;
}
