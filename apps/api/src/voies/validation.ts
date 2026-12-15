/** Contrôle des corps de POST /routes, PATCH /routes/:id et PUT /routes/:id/troncons (US-103, US-104). */
import { CLASSES_ROUTE, VITESSE_LIMITE_MAX, VITESSE_LIMITE_MIN, arrondiPk, erreurLigne, extraireLigne, type ClasseRoute, type LigneGeoJSON, type Troncon } from '@irap/shared';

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

const CHAMPS_TRONCON = ['pkDebut', 'pkFin', 'vitesseLimite', 'pietonsAttendus', 'cyclistesAttendus'];

/**
 * Forme des tronçons reçus ({ troncons: liste }, seul format accepté) : types et champs connus seulement.
 * Les règles de cohérence (couverture, trous, vitesses) sont celles de verifierTroncons, appliquées ensuite.
 * Les PK sont arrondis au mètre et les tronçons triés par PK.
 */
export function lireTroncons(corps: unknown): { troncons: Troncon[] } | { champs: Champs } {
  const liste = Array.isArray(corps) ? undefined : (corps as { troncons?: unknown } | null)?.troncons;
  if (!Array.isArray(liste)) return { champs: { troncons: 'Un objet { "troncons": [...] } est attendu' } };
  if (liste.length > 500) return { champs: { troncons: 'Trop de tronçons (500 au plus)' } };

  const champs: Champs = {};
  const troncons: Troncon[] = [];
  liste.forEach((t, i) => {
    const etiquette = `troncons[${i}]`;
    if (typeof t !== 'object' || t === null || Array.isArray(t)) {
      champs[etiquette] = 'Un objet est attendu';
      return;
    }
    const o = t as Record<string, unknown>;
    for (const cle of Object.keys(o)) if (!CHAMPS_TRONCON.includes(cle)) champs[`${etiquette}.${cle}`] = 'Champ non autorisé';
    if (!estNombre(o.pkDebut)) champs[`${etiquette}.pkDebut`] = 'PK de début manquant ou invalide';
    if (!estNombre(o.pkFin)) champs[`${etiquette}.pkFin`] = 'PK de fin manquant ou invalide';
    if (o.vitesseLimite !== undefined && !estNombre(o.vitesseLimite)) champs[`${etiquette}.vitesseLimite`] = `Vitesse limite de ${VITESSE_LIMITE_MIN} à ${VITESSE_LIMITE_MAX} km/h`;
    if (o.vitesseLimite === undefined) champs[`${etiquette}.vitesseLimite`] = 'Vitesse limite manquante';
    for (const cle of ['pietonsAttendus', 'cyclistesAttendus']) {
      if (o[cle] !== undefined && typeof o[cle] !== 'boolean') champs[`${etiquette}.${cle}`] = 'Vrai ou faux attendu';
    }
    if (Object.keys(champs).some((k) => k.startsWith(`${etiquette}.`) || k === etiquette)) return;
    troncons.push({
      pkDebut: arrondiPk(o.pkDebut as number),
      pkFin: arrondiPk(o.pkFin as number),
      vitesseLimite: o.vitesseLimite as number,
      pietonsAttendus: o.pietonsAttendus === true,
      cyclistesAttendus: o.cyclistesAttendus === true,
    });
  });
  if (Object.keys(champs).length > 0) return { champs };
  troncons.sort((a, b) => a.pkDebut - b.pkDebut || a.pkFin - b.pkFin);
  return { troncons };
}
