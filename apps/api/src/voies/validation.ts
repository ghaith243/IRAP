/** Contrôle des corps de POST /routes et PATCH /routes/:id (US-103). */
import { CLASSES_ROUTE, erreurLigne, extraireLigne, type ClasseRoute, type LigneGeoJSON } from '@irap/shared';

export type Champs = Record<string, string>;

export interface DonneesRoute {
  nom?: string;
  classe?: ClasseRoute;
  pkDebut?: number;
  pkFin?: number;
  trace?: LigneGeoJSON;
}

const CHAMPS_ROUTE = ['nom', 'classe', 'pkDebut', 'pkFin', 'trace'] as const;
const NOM_MAX = 100;
const estNombre = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** `complet` : tous les champs sont obligatoires (création) ; sinon seuls les champs présents sont contrôlés (modification). */
export function validerRoute(corps: unknown, complet: boolean): { donnees: DonneesRoute } | { champs: Champs } {
  if (typeof corps !== 'object' || corps === null || Array.isArray(corps)) return { champs: { corps: 'Un objet JSON est attendu' } };
  const c = corps as Record<string, unknown>;
  const champs: Champs = {};
  const donnees: DonneesRoute = {};

  for (const cle of Object.keys(c)) {
    if (!(CHAMPS_ROUTE as readonly string[]).includes(cle)) champs[cle] = 'Champ non autorisé';
  }
  const present = (cle: string) => complet || c[cle] !== undefined;

  if (present('nom')) {
    const nom = typeof c.nom === 'string' ? c.nom.trim() : '';
    if (nom === '' || nom.length > NOM_MAX) champs.nom = `Le nom est obligatoire (${NOM_MAX} caractères au plus)`;
    else donnees.nom = nom;
  }
  if (present('classe')) {
    if (typeof c.classe !== 'string' || !(CLASSES_ROUTE as readonly string[]).includes(c.classe)) {
      champs.classe = `La classe doit être ${CLASSES_ROUTE.join(', ')}`;
    } else donnees.classe = c.classe as ClasseRoute;
  }
  for (const cle of ['pkDebut', 'pkFin'] as const) {
    if (!present(cle)) continue;
    const v = c[cle];
    if (!estNombre(v) || v < 0) champs[cle] = 'Un PK est un nombre de kilomètres supérieur ou égal à 0';
    else donnees[cle] = v;
  }
  if (donnees.pkDebut !== undefined && donnees.pkFin !== undefined && donnees.pkFin <= donnees.pkDebut) {
    champs.pkFin = 'Le PK de fin doit être supérieur au PK de début';
  }
  if (present('trace')) {
    try {
      const ligne = extraireLigne(c.trace);
      const probleme = erreurLigne(ligne);
      if (probleme) champs.trace = probleme;
      else donnees.trace = ligne;
    } catch (e) {
      champs.trace = e instanceof Error ? e.message : 'Tracé illisible';
    }
  }

  if (!complet && Object.keys(champs).length === 0 && Object.keys(donnees).length === 0) champs.corps = 'Aucun champ à modifier';
  return Object.keys(champs).length > 0 ? { champs } : { donnees };
}
