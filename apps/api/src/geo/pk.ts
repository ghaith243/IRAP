/**
 * Référencement linéaire le long du tracé d'une route (TS-04, F1.7, F4.4).
 * Le tracé est une LineString orientée du PK de début vers le PK de fin :
 * le PK d'un point = PK de début + distance le long du tracé jusqu'au point projeté, ramenée à l'échelle des PK.
 */
import type { LigneGeoJSON } from '@irap/shared';
import { along, length, lineSliceAlong, lineString, nearestPointOnLine, point } from '@turf/turf';

const KM = { units: 'kilometers' as const };

/** Arrondi au mètre (3 décimales en km) pour éviter les 24.999999999. */
const auMetre = (km: number) => Math.round(km * 1000) / 1000;

function ligne(trace: LigneGeoJSON) {
  return lineString(trace.coordinates);
}

/** Longueur réelle du tracé, en km. */
export function longueurKm(trace: LigneGeoJSON): number {
  return length(ligne(trace), KM);
}

/** Étendue d'une route : les PK de ses deux extrémités. */
export interface Etendue {
  pkDebut: number;
  pkFin: number;
}

/**
 * Kilomètres de tracé pour 1 km de PK. Le tracé ne mesure jamais exactement pkFin − pkDebut (jusqu'à 2 % d'écart) :
 * l'écart est réparti sur toute la route, pour que le bout du tracé tombe exactement sur le PK de fin.
 */
function echelle(longueurTrace: number, route: Etendue): number {
  if (route.pkFin <= route.pkDebut) throw new Error('Le PK de fin doit être supérieur au PK de début');
  return longueurTrace / (route.pkFin - route.pkDebut);
}

/** PK d'une position GPS et sa distance au tracé (en mètres). */
export function pkDepuisPosition(
  trace: LigneGeoJSON,
  route: Etendue,
  lon: number,
  lat: number,
): { pk: number; distanceAuTraceM: number } {
  const l = ligne(trace);
  const projete = nearestPointOnLine(l, point([lon, lat]), KM);
  const props = projete.properties as Record<string, number | undefined>;
  // Turf 7 : totalDistance / pointDistance (anciens noms : location / dist).
  const leLongKm = props.totalDistance ?? props.location ?? 0;
  const ecartKm = props.pointDistance ?? props.dist ?? 0;
  const pk = route.pkDebut + leLongKm / echelle(length(l, KM), route);
  return { pk: auMetre(Math.min(pk, route.pkFin)), distanceAuTraceM: Math.round(ecartKm * 1000 * 10) / 10 };
}

/** Position [longitude, latitude] d'un PK sur le tracé. */
export function positionDepuisPk(trace: LigneGeoJSON, route: Etendue, pk: number): [number, number] {
  const l = ligne(trace);
  const total = length(l, KM);
  const distance = Math.min(Math.max((pk - route.pkDebut) * echelle(total, route), 0), total);
  const p = along(l, distance, KM);
  return p.geometry.coordinates as [number, number];
}

/** Numéro du segment (ou de la section) qui contient ce PK. Le PK de fin appartient au dernier segment. */
export function numeroSegment(pk: number, etendue: Etendue, pasKm: number): number {
  const dernier = Math.ceil((etendue.pkFin - etendue.pkDebut) / pasKm - 1e-9) - 1;
  return Math.min(dernier, Math.max(0, Math.floor((pk - etendue.pkDebut) / pasKm + 1e-9)));
}

export interface Morceau {
  numero: number;
  pkDebut: number;
  pkFin: number;
  geometrie: LigneGeoJSON;
}

/**
 * Découpe un tracé qui va de pkDebut à pkFin en morceaux de pasKm (segments de 0,1 km ou sections de 1 km),
 * mesurés en PK. Le dernier morceau garde sa vraie longueur et finit au bout du tracé.
 * Pour une campagne qui ne couvre qu'une partie de la route : découper d'abord le tracé avec trancher().
 */
export function decouper(trace: LigneGeoJSON, pkDebut: number, pkFin: number, pasKm: number): Morceau[] {
  if (pasKm <= 0) throw new Error('Le pas doit être positif');

  const l = ligne(trace);
  const total = length(l, KM);
  const facteur = echelle(total, { pkDebut, pkFin });
  const etendueKm = pkFin - pkDebut;
  const nombre = Math.ceil(etendueKm / pasKm - 1e-9);
  const morceaux: Morceau[] = [];

  for (let i = 0; i < nombre; i++) {
    const debut = i * pasKm;
    const fin = Math.min((i + 1) * pasKm, etendueKm);
    const tranche = lineSliceAlong(l, debut * facteur, Math.min(fin * facteur, total), KM);
    morceaux.push({
      numero: i,
      pkDebut: auMetre(pkDebut + debut),
      pkFin: auMetre(pkDebut + fin),
      geometrie: { type: 'LineString', coordinates: tranche.geometry.coordinates as [number, number][] },
    });
  }
  return morceaux;
}

/**
 * Portion du tracé d'une route entre deux PK (tronçon, US-104, ou partie couverte par une campagne, US-105).
 * null si ces PK sont hors de la route.
 */
export function trancher(trace: LigneGeoJSON, route: Etendue, pkDebut: number, pkFin: number): LigneGeoJSON | null {
  const l = ligne(trace);
  const total = length(l, KM);
  const facteur = echelle(total, route);
  const debut = Math.max(0, (pkDebut - route.pkDebut) * facteur);
  const fin = Math.min(total, (pkFin - route.pkDebut) * facteur);
  if (fin - debut < 1e-6) return null;
  const tranche = lineSliceAlong(l, debut, fin, KM);
  return { type: 'LineString', coordinates: tranche.geometry.coordinates as [number, number][] };
}
