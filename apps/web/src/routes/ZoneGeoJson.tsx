/** Zone de dépôt d'un fichier GeoJSON (glisser-déposer, ou clic pour choisir un fichier). */
import type { LigneGeoJSON } from '@irap/shared';
import { useRef, useState, type DragEvent } from 'react';
import { TAILLE_MAX_OCTETS, lireGeoJson } from './geojson';

export function ZoneGeoJson({
  onLigne,
  nomFichier,
  libelle = 'Déposez ici le fichier GeoJSON du tracé',
}: {
  onLigne: (ligne: LigneGeoJSON | null, nomFichier: string | null) => void;
  nomFichier: string | null;
  libelle?: string;
}) {
  const [survol, setSurvol] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  async function lire(fichier: File | undefined) {
    if (!fichier) return;
    setErreur(null);
    if (fichier.size > TAILLE_MAX_OCTETS) {
      setErreur('Ce fichier est trop gros (4 Mo au plus).');
      onLigne(null, null);
      return;
    }
    const resultat = lireGeoJson(await fichier.text());
    if ('erreur' in resultat) {
      setErreur(resultat.erreur);
      onLigne(null, null);
    } else {
      onLigne(resultat.ligne, fichier.name);
    }
  }

  function deposer(e: DragEvent) {
    e.preventDefault();
    setSurvol(false);
    void lire(e.dataTransfer.files[0]);
  }

  return (
    <div>
      <div
        className={`zone-depot${survol ? ' survol' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setSurvol(true);
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={deposer}
        onClick={() => champ.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            champ.current?.click();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Zone de dépôt du fichier GeoJSON"
      >
        <p>{nomFichier ? `Fichier lu : ${nomFichier}` : libelle}</p>
        <p className="discret">ou cliquez pour choisir un fichier (.geojson, .json)</p>
        <input
          ref={champ}
          type="file"
          accept=".geojson,.json,application/geo+json,application/json"
          data-testid="champ-fichier"
          hidden
          onChange={(e) => {
            void lire(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
    </div>
  );
}
