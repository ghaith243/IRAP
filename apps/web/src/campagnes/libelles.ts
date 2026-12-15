/** Textes français des statuts et des sens de campagne. */
import type { Sens, StatutCampagne } from '@irap/shared';

export const LIBELLE_STATUT: Record<StatutCampagne, string> = {
  preparee: 'Préparée',
  en_cours: 'En cours',
  terminee: 'Terminée',
  validee: 'Validée',
};

export const LIBELLE_SENS: Record<Sens, string> = { aller: 'Aller', retour: 'Retour' };

/** Les deux choix du formulaire : le sens dit dans quel ordre on parcourt les PK. */
export const LIBELLE_SENS_LONG: Record<Sens, string> = {
  aller: 'aller : PK croissants',
  retour: 'retour : PK décroissants',
};

/** « 2026-12-20T00:00:00.000Z » → « 20/12/2026 ». La date d'une campagne est un jour, sans fuseau : on l'affiche en UTC. */
export const dateFr = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'UTC' });

/** « 2026-12-20T00:00:00.000Z » → « 2026-12-20 » (valeur d'un champ date). */
export const dateChamp = (iso: string) => iso.slice(0, 10);

/** Aujourd'hui, au format d'un champ date, dans le fuseau de l'utilisateur. */
export function aujourdhui(): string {
  const d = new Date();
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}
