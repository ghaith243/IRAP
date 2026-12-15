/** Outils purs pour importer le tracé d'une route (TS-04). */
import type { LigneGeoJSON } from '@irap/shared';

/** « 33.3549,10.5055 » (latitude,longitude, comme Google Maps) → [longitude, latitude]. */
export function lireLatLon(texte: string): [number, number] {
  const morceaux = texte.split(',').map((s) => Number(s.trim()));
  const [lat, lon] = morceaux;
  if (morceaux.length !== 2 || lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon)) {
    throw new Error(`Position illisible : « ${texte} ». Format attendu : latitude,longitude (ex. 33.3549,10.5055)`);
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error(`Position hors limites : « ${texte} »`);
  }
  return [lon, lat];
}

/** URL du serveur de démonstration OSRM (données OpenStreetMap) pour un itinéraire en voiture. */
export function urlOsrm(points: [number, number][], base = 'https://router.project-osrm.org'): string {
  if (points.length < 2) throw new Error('Il faut au moins un départ et une arrivée');
  const coords = points.map(([lon, lat]) => `${lon},${lat}`).join(';');
  return `${base}/route/v1/driving/${coords}?overview=full&geometries=geojson`;
}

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

/** Feature GeoJSON d'une route, prête à être exportée (puis réimportée avec --fichier). */
export function versFeature(route: { nom: string; classe: string; pkDebut: number; pkFin: number; trace: LigneGeoJSON }, longueurTraceKm: number) {
  return {
    type: 'Feature' as const,
    properties: {
      nom: route.nom,
      classe: route.classe,
      pkDebut: route.pkDebut,
      pkFin: route.pkFin,
      longueurKm: Math.round(longueurTraceKm * 1000) / 1000,
    },
    geometry: { type: 'LineString' as const, coordinates: route.trace.coordinates },
  };
}
