/** Amène la carte sur un segment choisi dans la liste (US-305). */
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

/** Assez près pour distinguer un segment de 100 m. */
const ZOOM_MIN = 15;

export function CentrerSur({ coordinates, fois }: { coordinates: readonly [number, number][]; fois: number }) {
  const carte = useMap();
  const [lon, lat] = coordinates[Math.floor(coordinates.length / 2)]!;
  useEffect(() => {
    carte.setView([lat, lon], Math.max(carte.getZoom(), ZOOM_MIN));
  }, [carte, lat, lon, fois]);
  return null;
}
