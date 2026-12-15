/** Couleur d'un tronçon selon sa vitesse limite (carte de l'écran « Routes »). */

export interface PalierVitesse {
  /** Vitesse limite maximale du palier, en km/h. */
  jusqua: number;
  couleur: string;
  libelle: string;
}

export const PALIERS_VITESSE: readonly PalierVitesse[] = [
  { jusqua: 40, couleur: '#b2182b', libelle: '≤ 40 km/h' },
  { jusqua: 60, couleur: '#ef8a62', libelle: '50 à 60 km/h' },
  { jusqua: 80, couleur: '#f2c94c', libelle: '70 à 80 km/h' },
  { jusqua: 90, couleur: '#67a9cf', libelle: '90 km/h' },
  { jusqua: 110, couleur: '#2166ac', libelle: '100 à 110 km/h' },
  { jusqua: Infinity, couleur: '#053061', libelle: '≥ 120 km/h' },
];

export function couleurVitesse(vitesseKmh: number): string {
  return (PALIERS_VITESSE.find((p) => vitesseKmh <= p.jusqua) ?? PALIERS_VITESSE.at(-1)!).couleur;
}
