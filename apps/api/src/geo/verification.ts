/**
 * Contrôle d'un tracé contre les voies OpenStreetMap (TS-04) : calcul pur, sans réseau.
 * Les appels Overpass sont dans apps/api/src/scripts/verifier-trace.ts.
 */
import type { LigneGeoJSON } from '@irap/shared';
import { distance, lineString, nearestPointOnLine, point } from '@turf/turf';
import { ECART_LONGUEUR_MAX, ecartLongueur } from './trace';

export const SEUIL_VOIE_M = 30;
export const PART_MIN = 0.95;

/** Une voie OSM : suite de points [longitude, latitude]. */
export type Voie = [number, number][];

export interface Portion {
  pkDebut: number;
  pkFin: number;
  nbPoints: number;
  /** Plus grande distance à la voie la plus proche dans la portion, en mètres. */
  ecartMaxM: number;
}

export interface Analyse {
  nbPoints: number;
  nbProches: number;
  /** Part des points à moins de `seuilM` d'une voie, entre 0 et 1. */
  part: number;
  portions: Portion[];
}

/** Distance (m) d'un point [lon, lat] à la voie la plus proche ; Infinity s'il n'y a aucune voie. */
export function distanceAuxVoiesM(p: [number, number], voies: Voie[]): number {
  let meilleure = Infinity;
  for (const voie of voies) {
    if (voie.length < 2) continue;
    const proche = nearestPointOnLine(lineString(voie), point(p), { units: 'meters' });
    const props = proche.properties as Record<string, number | undefined>;
    meilleure = Math.min(meilleure, props.pointDistance ?? props.dist ?? Infinity);
  }
  return meilleure;
}

/** PK de chaque point du tracé : pkDebut + distance cumulée le long du tracé (km). */
export function pkDesPoints(trace: LigneGeoJSON, pkDebut: number): number[] {
  let cumul = 0;
  return trace.coordinates.map((c, i) => {
    if (i > 0) cumul += distance(point(trace.coordinates[i - 1]!), point(c), { units: 'kilometers' });
    return pkDebut + cumul;
  });
}

const arrondi = (x: number, decimales = 3) => Math.round(x * 10 ** decimales) / 10 ** decimales;

/** Part des points du tracé proches d'une voie, et liste des portions qui s'en écartent. */
export function analyserTrace(trace: LigneGeoJSON, pkDebut: number, voies: Voie[], seuilM = SEUIL_VOIE_M): Analyse {
  const pks = pkDesPoints(trace, pkDebut);
  const ecarts = trace.coordinates.map((c) => distanceAuxVoiesM(c, voies));
  const portions: Portion[] = [];
  let courante: { debut: number; fin: number; n: number; max: number } | null = null;

  ecarts.forEach((e, i) => {
    if (e > seuilM) {
      courante = courante
        ? { ...courante, fin: i, n: courante.n + 1, max: Math.max(courante.max, e) }
        : { debut: i, fin: i, n: 1, max: e };
    } else if (courante) {
      portions.push(versPortion(courante, pks));
      courante = null;
    }
  });
  if (courante) portions.push(versPortion(courante, pks));

  const nbProches = ecarts.filter((e) => e <= seuilM).length;
  return { nbPoints: ecarts.length, nbProches, part: ecarts.length ? nbProches / ecarts.length : 0, portions };
}

function versPortion(c: { debut: number; fin: number; n: number; max: number }, pks: number[]): Portion {
  return {
    pkDebut: arrondi(pks[c.debut]!),
    pkFin: arrondi(pks[c.fin]!),
    nbPoints: c.n,
    ecartMaxM: Number.isFinite(c.max) ? Math.round(c.max) : c.max,
  };
}

export interface ComparaisonLongueur {
  attenduKm: number;
  mesureKm: number;
  ecart: number;
  ok: boolean;
}

export function comparerLongueur(longueurKm: number, pkDebut: number, pkFin: number): ComparaisonLongueur {
  const ecart = ecartLongueur(longueurKm, pkDebut, pkFin);
  return { attenduKm: pkFin - pkDebut, mesureKm: longueurKm, ecart, ok: ecart <= ECART_LONGUEUR_MAX };
}

/** Échappe un texte pour l'insérer dans une expression régulière Overpass. */
const echapper = (texte: string) => texte.replace(/[.*+?^${}()|[\]\\"]/g, '\\$&');

/**
 * Requête Overpass : voies dont le tag ref vaut exactement l'une des valeurs données,
 * dans l'emprise du tracé élargie de `margeDeg` degrés.
 */
export function requeteOverpass(refs: string[], trace: LigneGeoJSON, margeDeg = 0.005): string {
  if (refs.length === 0) throw new Error('Indiquez au moins une valeur de ref');
  const lons = trace.coordinates.map((c) => c[0]);
  const lats = trace.coordinates.map((c) => c[1]);
  const bbox = [Math.min(...lats) - margeDeg, Math.min(...lons) - margeDeg, Math.max(...lats) + margeDeg, Math.max(...lons) + margeDeg]
    .map((x) => x.toFixed(6))
    .join(',');
  const motif = refs.map(echapper).join('|');
  return `[out:json][timeout:60];\nway["highway"]["ref"~"^(${motif})$"](${bbox});\nout geom;`;
}

/** Voies d'une réponse Overpass `out geom`. */
export function voiesDepuisOverpass(reponse: unknown): Voie[] {
  const elements = (reponse as { elements?: { type?: string; geometry?: { lat: number; lon: number }[] }[] })?.elements;
  if (!Array.isArray(elements)) throw new Error('Réponse Overpass illisible (pas de liste « elements »)');
  return elements
    .filter((e) => e.type === 'way' && Array.isArray(e.geometry) && e.geometry.length >= 2)
    .map((e) => e.geometry!.map((p) => [p.lon, p.lat] as [number, number]));
}
