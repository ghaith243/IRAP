/** Le segment choisi sur la carte : photo, étoiles, facteur dominant, attributs et détail du calcul (US-303). À monter avec key={id}. */
import {
  ATTRIBUTS,
  LIBELLES_CATEGORIE,
  LIBELLES_COLLISION,
  LIBELLES_VALEURS,
  facteurDominant,
  type CategorieUsagers,
  type CodeAttribut,
  type SegmentDetail,
} from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { pk } from '../format';
import { urlPhoto } from '../photos/fichier';
import { LIBELLE_BADGE, badgeEnregistre, resumeOrigines } from '../validation/controle';
import { SimulationSegment } from './SimulationSegment';
import { TableauEtoiles } from './TableauEtoiles';

export function PanneauSegment({ id, categorie }: { id: string; categorie: CategorieUsagers }) {
  const [segment, setSegment] = useState<SegmentDetail | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [imageEnErreur, setImageEnErreur] = useState(false);

  useEffect(() => {
    let actif = true;
    appelApi<SegmentDetail>(`/segments/${id}`)
      .then((s) => actif && setSegment(s))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id]);

  if (erreur) {
    return (
      <p className="alerte" role="alert">
        {erreur}
      </p>
    );
  }
  if (!segment) return <p className="discret">Chargement…</p>;

  const photo = segment.photos[0];
  const resultat = segment.calcul?.resultats[categorie];
  const finales = Object.fromEntries(segment.attributs.map((a) => [a.nom, a.valeurFinale ?? ''])) as Record<CodeAttribut, string>;
  const dominant = resultat?.statut === 'calcule' ? facteurDominant(resultat.termes, finales) : null;
  return (
    <div data-testid="panneau-segment">
      <h2>
        Segment PK {pk(segment.pkDebut)} à {pk(segment.pkFin)}
      </h2>
      <div className="visionneuse-image">
        {photo && !imageEnErreur ? (
          <img src={urlPhoto(photo.id)} alt={`Photo du segment PK ${pk(segment.pkDebut)}`} onError={() => setImageEnErreur(true)} />
        ) : (
          <p>{photo ? 'Image introuvable sur le serveur.' : 'Pas de photo sur ce segment.'}</p>
        )}
      </div>
      {!segment.calcul ? (
        <p className="discret">Segment incomplet : ses 8 attributs ne sont pas validés, il n'a donc pas d'étoiles.</p>
      ) : (
        <>
          {dominant && (
            <p>
              Ce qui pèse le plus pour les {LIBELLES_CATEGORIE[categorie].toLowerCase()} : <strong>{dominant.cause}</strong> (
              {LIBELLES_COLLISION[dominant.type].toLowerCase()}).
            </p>
          )}
          <TableauEtoiles calcul={segment.calcul} />
          <SimulationSegment id={id} attributs={finales} />
        </>
      )}
      <h3>Attributs</h3>
      {segment.controle && segment.statut === 'valide' && (
        <p className="discret" data-testid="origines">
          {resumeOrigines(segment.attributs)}
          {segment.photoInutilisable && ' · photo inutilisable'}
          <br />
          Validé par {segment.controle.par} le {new Date(segment.controle.le).toLocaleString('fr-FR')}
        </p>
      )}
      <dl className="fiche-infos">
        {segment.attributs.map((a) => {
          const b = badgeEnregistre(a);
          return (
            <div key={a.nom} className="ligne-infos">
              <dt>{ATTRIBUTS[a.nom].libelle}</dt>
              <dd>
                {a.valeurFinale === null ? '—' : (LIBELLES_VALEURS[a.valeurFinale] ?? a.valeurFinale)}{' '}
                {b && <span className={`origine origine-${b}`}>{LIBELLE_BADGE[b]}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}