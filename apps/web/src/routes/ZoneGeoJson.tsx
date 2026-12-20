/** Zone de dépôt d'un fichier GeoJSON (glisser-déposer, ou clic pour choisir un fichier). */
import type { LigneGeoJSON } from '@irap/shared';
import { useState } from 'react';
import { ZoneDepot } from '../ZoneDepot';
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
  const [erreur, setErreur] = useState<string | null>(null);

  async function lire(fichier: File) {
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

  return (
    <div>
      <ZoneDepot
        nom="Zone de dépôt du fichier GeoJSON"
        texte={nomFichier ? `Fichier lu : ${nomFichier}` : libelle}
        formats=".geojson, .json"
        accept=".geojson,.json,application/geo+json,application/json"
        onFichier={(f) => void lire(f)}
      />
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
    </div>
  );
}
