/**
 * Référencement linéaire le long du tracé d'une route (TS-04, F1.7, F4.4).
 * Le tracé est une LineString orientée du PK de début vers le PK de fin :
 * le PK d'un point = PK de début + distance le long du tracé jusqu'au point projeté.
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

/** PK d'une position GPS et sa distance au tracé (en mètres). */
export function pkDepuisPosition(
  trace: LigneGeoJSON,
  pkDebut: number,
  lon: number,
  lat: number,
): { pk: number; distanceAuTraceM: number } {
  const projete = nearestPointOnLine(ligne(trace), point([lon, lat]), KM);
  const props = projete.properties as Record<string, number | undefined>;
  // Turf 7 : totalDistance / pointDistance (anciens noms : location / dist).
  const leLongKm = props.totalDistance ?? props.location ?? 0;
  const ecartKm = props.pointDistance ?? props.dist ?? 0;
  return { pk: auMetre(pkDebut + leLongKm), distanceAuTraceM: Math.round(ecartKm * 1000 * 10) / 10 };
}

/** Position [longitude, latitude] d'un PK sur le tracé. */
export function positionDepuisPk(trace: LigneGeoJSON, pkDebut: number, pk: number): [number, number] {
  const distance = Math.min(Math.max(pk - pkDebut, 0), longueurKm(trace));
  const p = along(ligne(trace), distance, KM);
  return p.geometry.coordinates as [number, number];
}

/** Numéro du segment (ou de la section) qui contient ce PK. */
export function numeroSegment(pk: number, pkDebut: number, pasKm: number): number {
  return Math.max(0, Math.floor((pk - pkDebut) / pasKm + 1e-9));
}

export interface Morceau {
  numero: number;
  pkDebut: number;
  pkFin: number;
  geometrie: LigneGeoJSON;
}

/**
 * Découpe le tracé entre pkDebut et pkFin en morceaux de pasKm (segments de 0,1 km
 * ou sections de 1 km). Le dernier morceau garde sa vraie longueur.
 * Si le tracé est plus court que pkFin − pkDebut, le découpage s'arrête au bout du tracé.
 */
export function decouper(trace: LigneGeoJSON, pkDebut: number, pkFin: number, pasKm: number): Morceau[] {
  if (pasKm <= 0) throw new Error('Le pas doit être positif');
  if (pkFin <= pkDebut) throw new Error('Le PK de fin doit être supérieur au PK de début');

  const l = ligne(trace);
  const longueurUtile = Math.min(pkFin - pkDebut, length(l, KM));
  const nombre = Math.ceil(longueurUtile / pasKm - 1e-9);
  const morceaux: Morceau[] = [];

  for (let i = 0; i < nombre; i++) {
    const debut = i * pasKm;
    const fin = Math.min((i + 1) * pasKm, longueurUtile);
    const tranche = lineSliceAlong(l, debut, fin, KM);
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
 * Portion du tracé entre deux PK (le tracé d'un tronçon de route, US-104). Les distances se comptent
 * depuis le PK de début de la route, comme pour decouper. null si le tracé n'atteint pas ces PK.
 */
export function trancher(trace: LigneGeoJSON, pkDebutRoute: number, pkDebut: number, pkFin: number): LigneGeoJSON | null {
  const l = ligne(trace);
  const total = length(l, KM);
  const debut = Math.max(0, pkDebut - pkDebutRoute);
  const fin = Math.min(total, pkFin - pkDebutRoute);
  if (fin - debut < 1e-6) return null;
  const tranche = lineSliceAlong(l, debut, fin, KM);
  return { type: 'LineString', coordinates: tranche.geometry.coordinates as [number, number][] };
}
