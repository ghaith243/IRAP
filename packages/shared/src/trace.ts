/** Outils purs sur le tracé d'une route (TS-04, US-103), partagés entre l'API, le script d'import et l'écran. */
import type { LigneGeoJSON } from './domaine';

/**
 * Extrait une LineString d'un GeoJSON : géométrie seule, Feature, ou FeatureCollection
 * contenant une seule ligne (fichier dessiné sur geojson.io par exemple).
 */
export function extraireLigne(geojson: unknown): LigneGeoJSON {
  const g = geojson as { type?: string; geometry?: unknown; features?: unknown[]; coordinates?: unknown };
  if (g?.type === 'FeatureCollection') {
    const lignes = (g.features ?? [])
      .map((f) => (f as { geometry?: { type?: string } }).geometry)
      .filter((geo) => geo?.type === 'LineString');
    if (lignes.length !== 1) {
      throw new Error(`Le fichier doit contenir exactement une ligne (LineString), il en contient ${lignes.length}`);
    }
    return extraireLigne(lignes[0]);
  }
  if (g?.type === 'Feature') return extraireLigne(g.geometry);
  if (g?.type === 'LineString' && Array.isArray(g.coordinates) && g.coordinates.length >= 2) {
    const coordinates = (g.coordinates as number[][]).map((p) => [Number(p[0]), Number(p[1])] as [number, number]);
    return { type: 'LineString', coordinates };
  }
  throw new Error(`Géométrie non prise en charge : ${g?.type ?? 'inconnue'} (une LineString est attendue)`);
}

/** Écart relatif maximal toléré entre la longueur du tracé et l'étendue des PK (2 %). */
export const ECART_LONGUEUR_MAX = 0.02;

/** Écart relatif entre la longueur du tracé et l'étendue des PK déclarés. */
export function ecartLongueur(longueurTraceKm: number, pkDebut: number, pkFin: number): number {
  const attendu = pkFin - pkDebut;
  return Math.abs(longueurTraceKm - attendu) / attendu;
}

/** Rayon terrestre moyen de Turf (mètres) : la longueur calculée ici est celle de l'API, au mètre près. */
const RAYON_TERRE_M = 6371008.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distance (km) entre deux positions [longitude, latitude], formule de haversine. */
export function distanceKm(a: readonly number[], b: readonly number[]): number {
  const dLat = rad(b[1]! - a[1]!);
  const dLon = rad(b[0]! - a[0]!);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1]!)) * Math.cos(rad(b[1]!)) * Math.sin(dLon / 2) ** 2;
  return (2 * RAYON_TERRE_M * Math.asin(Math.min(1, Math.sqrt(h)))) / 1000;
}

/** Longueur d'une ligne, en km (l'écran l'affiche avant l'enregistrement, sans attendre l'API). */
export function longueurTraceKm(coordinates: readonly (readonly number[])[]): number {
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) total += distanceKm(coordinates[i - 1]!, coordinates[i]!);
  return total;
}

/** Message si la ligne n'est pas exploitable (moins de 2 points, coordonnées hors limites ou non numériques), sinon null. */
export function erreurLigne(ligne: LigneGeoJSON): string | null {
  const c = ligne.coordinates;
  if (!Array.isArray(c) || c.length < 2) return 'Le tracé doit avoir au moins 2 points';
  for (const p of c) {
    if (!Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      return 'Le tracé contient un point illisible';
    }
    if (Math.abs(p[0]!) > 180 || Math.abs(p[1]!) > 90) return 'Le tracé contient un point hors limites (longitude, latitude attendues)';
  }
  return null;
}
