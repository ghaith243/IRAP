/** Zone où l'on dépose un fichier, ou que l'on clique pour en choisir un. */
import { useRef, useState, type DragEvent } from 'react';

export function ZoneDepot({
  nom,
  texte,
  formats,
  accept,
  onFichier,
}: {
  nom: string;
  texte: string;
  /** Extensions acceptées, en clair. */
  formats: string;
  accept: string;
  onFichier: (fichier: File) => void;
}) {
  const [survol, setSurvol] = useState(false);
  const champ = useRef<HTMLInputElement>(null);

  function deposer(e: DragEvent) {
    e.preventDefault();
    setSurvol(false);
    const fichier = e.dataTransfer.files[0];
    if (fichier) onFichier(fichier);
  }

  return (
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
      aria-label={nom}
    >
      <p>{texte}</p>
      <p className="discret">ou cliquez pour choisir un fichier ({formats})</p>
      <input
        ref={champ}
        type="file"
        accept={accept}
        data-testid="champ-fichier"
        hidden
        onChange={(e) => {
          const fichier = e.target.files?.[0];
          if (fichier) onFichier(fichier);
          e.target.value = '';
        }}
      />
    </div>
  );
}
