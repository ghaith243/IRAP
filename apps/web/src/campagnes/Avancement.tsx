import { nombre } from '../format';

/** « 12 / 125 photos » avec une barre de progression. */
export function Avancement({ photosRecues, photosAttendues }: { photosRecues: number; photosAttendues: number }) {
  const pourcent = photosAttendues > 0 ? Math.min(100, Math.round((photosRecues / photosAttendues) * 100)) : 0;
  return (
    <span className="avancement">
      <span data-testid="avancement-texte">
        {nombre(photosRecues)} / {nombre(photosAttendues)} photos
      </span>
      <progress value={photosRecues} max={Math.max(photosAttendues, 1)} aria-label={`${pourcent} % des photos reçues`} />
    </span>
  );
}
