/** Un point par photo sur la carte : miniature au survol, clic pour l'ouvrir dans la visionneuse (US-111). */
import type { PhotoCampagne } from '@irap/shared';
import { memo, useEffect } from 'react';
import { CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { pk } from '../format';
import { urlPhoto } from './fichier';

const BLEU = '#12406b';
const ROUGE = '#b3261e';

/** Mémorisé : avec 600 photos, passer à la suivante ne doit pas redessiner tous les points. */
export const PointsPhotos = memo(function PointsPhotos({ photos, choisir }: { photos: PhotoCampagne[]; choisir: (index: number) => void }) {
  return photos.map((p, i) => (
    <CircleMarker
      key={p.id}
      center={[p.lat, p.lon]}
      radius={5}
      pathOptions={{ stroke: false, fillColor: p.horsItineraire ? ROUGE : BLEU, fillOpacity: 0.85 }}
      eventHandlers={{ click: () => choisir(i) }}
    >
      <Tooltip direction="auto" offset={[8, 0]}>
        <div className="infobulle-photo">
          <img src={urlPhoto(p.id, 'thumb')} alt="" width={160} height={90} />
          <div>{p.pk === null ? 'Hors itinéraire' : `PK ${pk(p.pk)}`}</div>
        </div>
      </Tooltip>
    </CircleMarker>
  ));
});

/** La photo affichée dans la visionneuse : la carte la suit quand elle sort de l'écran. */
export function PointCourant({ photo }: { photo: PhotoCampagne }) {
  const carte = useMap();
  useEffect(() => {
    if (!carte.getBounds().pad(-0.1).contains([photo.lat, photo.lon])) carte.panTo([photo.lat, photo.lon]);
  }, [carte, photo.lat, photo.lon]);
  return (
    <CircleMarker
      center={[photo.lat, photo.lon]}
      radius={11}
      interactive={false}
      pathOptions={{ color: '#f59e0b', weight: 4, fillOpacity: 0 }}
    />
  );
}
