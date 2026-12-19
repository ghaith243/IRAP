/** Carte Leaflet (react-leaflet) sur les tuiles OpenStreetMap, avec leur attribution obligatoire. */
import type { LatLngBoundsExpression, LatLngTuple } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, type ReactNode } from 'react';
import { MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';

export interface LigneCarte {
  cle: string;
  /** Coordonnées GeoJSON : [longitude, latitude]. */
  coordinates: readonly (readonly number[])[];
  couleur: string;
  epaisseur?: number;
  /** Texte affiché au survol. */
  infobulle?: string;
  /** Ligne pleine ou pointillée. */
  pointille?: boolean;
}

const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const CENTRE_MEDENINE: LatLngTuple = [33.35, 10.5];

const versLatLng = (c: readonly number[]): LatLngTuple => [c[1]!, c[0]!];

/** Cadre la carte sur l'ensemble des lignes à chaque fois que leur étendue change. */
function Cadrage({ limites, cle }: { limites: LatLngBoundsExpression | null; cle: string }) {
  const carte = useMap();
  useEffect(() => {
    if (limites) carte.fitBounds(limites, { padding: [24, 24], maxZoom: 15 });
    // `cle` résume l'étendue : on ne recadre pas quand seules les couleurs changent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carte, cle]);
  return null;
}

export function Carte({ lignes, hauteur = 360, children }: { lignes: LigneCarte[]; hauteur?: number; children?: ReactNode }) {
  const points = lignes.flatMap((l) => l.coordinates.map(versLatLng));
  const limites: LatLngBoundsExpression | null = points.length > 0 ? points : null;
  const cle = points.length === 0 ? 'vide' : `${points.length}|${points[0]!.join(',')}|${points.at(-1)!.join(',')}`;

  return (
    <MapContainer center={CENTRE_MEDENINE} zoom={9} style={{ height: hauteur }} className="carte" scrollWheelZoom={false} preferCanvas>
      <TileLayer attribution={ATTRIBUTION} url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      {lignes.map((l) => (
        <Polyline
          key={l.cle}
          positions={l.coordinates.map(versLatLng)}
          pathOptions={{ color: l.couleur, weight: l.epaisseur ?? 4, opacity: 0.9, dashArray: l.pointille ? '6 8' : undefined }}
        >
          {l.infobulle && <Tooltip sticky>{l.infobulle}</Tooltip>}
        </Polyline>
      ))}
      {children}
      <Cadrage limites={limites} cle={cle} />
    </MapContainer>
  );
}
