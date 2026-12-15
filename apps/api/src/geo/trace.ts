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

// extraireLigne, ecartLongueur et ECART_LONGUEUR_MAX vivent dans packages/shared : l'écran d'ajout d'une route les utilise aussi.
export { ECART_LONGUEUR_MAX, ecartLongueur, extraireLigne } from '@irap/shared';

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
