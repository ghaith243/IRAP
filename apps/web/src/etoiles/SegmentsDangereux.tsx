/** Segments à 1 ou 2 étoiles, du plus dangereux au moins dangereux, avec leur cause (F3.5, US-305). À monter avec key={categorie}. */
import { LIBELLES_CATEGORIE, LIBELLES_COLLISION, type CategorieUsagers, type SegmentDangereux } from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { nombre, pk } from '../format';
import { Etoiles } from './TableauEtoiles';

interface Props {
  campagne: string;
  categorie: CategorieUsagers;
  choisi: string | null;
  montrer: (segment: string) => void;
}

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function SegmentsDangereux({ campagne, categorie, choisi, montrer }: Props) {
  const [segments, setSegments] = useState<SegmentDangereux[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<SegmentDangereux[]>(`/campaigns/${campagne}/worst?category=${categorie}`)
      .then((s) => actif && setSegments(s))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [campagne, categorie]);

  return (
    <section data-testid="segments-dangereux">
      <h2>
        Où intervenir en premier : {LIBELLES_CATEGORIE[categorie].toLowerCase()}
        {segments && ` (${segments.length})`}
      </h2>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!segments && !erreur && <p className="discret">Chargement…</p>}
      {segments?.length === 0 && <p className="discret">Aucun segment noté à 1 ou 2 étoiles pour cette catégorie.</p>}
      {segments && segments.length > 0 && (
        <>
          <p className="discret">Segments à 1 ou 2 étoiles, le score de risque (SRS) le plus élevé d'abord.</p>
          <div className="defile">
            <table className="comptes tableau-cartes">
              <thead>
                <tr>
                  <th>Segment</th>
                  <th>Étoiles</th>
                  <th>SRS</th>
                  <th>Ce qui pèse le plus</th>
                </tr>
              </thead>
              <tbody>
                {segments.map((s) => (
                  <tr key={s.id} className={s.id === choisi ? 'ligne-choisie' : undefined}>
                    <td data-libelle="Segment">
                      <button type="button" className="lien" onClick={() => montrer(s.id)} title="Voir sur la carte">
                        PK {pk(s.pkDebut)} à {pk(s.pkFin)}
                      </button>
                    </td>
                    <td data-libelle="Étoiles">
                      <Etoiles nombre={s.etoiles} />
                    </td>
                    <td data-libelle="SRS">{nombre(s.srs, 2)}</td>
                    <td data-libelle="Cause">
                      {majuscule(s.facteur.cause)} <span className="discret">({LIBELLES_COLLISION[s.facteur.type].toLowerCase()})</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
