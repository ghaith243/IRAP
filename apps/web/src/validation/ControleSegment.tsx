/** Un segment à contrôler : sa photo à côté des 8 attributs proposés par l'IA (US-206). À monter avec key={id}. */
import { ATTRIBUTS, LIBELLES_VALEURS, type CodeAttribut, type CorpsDecision, type SegmentDetail } from '@irap/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErreurApi, appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { TableauEtoiles } from '../etoiles/TableauEtoiles';
import { nombre, pk } from '../format';
import { urlPhoto } from '../photos/fichier';
import { LIBELLE_BADGE, actionClavier, badge, choixInitial, confianceFaible, estComplet, type Choix } from './controle';

interface Props {
  id: string;
  seuil: number;
  /** Corrections non enregistrées, gardées si l'on va voir un autre segment puis que l'on revient. */
  brouillons: Map<string, Choix>;
  surDecision: (segment: SegmentDetail) => void;
}

export function ControleSegment({ id, seuil, brouillons, surDecision }: Props) {
  const [segment, setSegment] = useState<SegmentDetail | null>(null);
  const [choix, setChoix] = useState<Choix>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [numeroPhoto, setNumeroPhoto] = useState(0);
  /** Photos affichées ou en erreur : on ne valide pas un segment dont on n'a vu aucune photo. */
  const [image, setImage] = useState<'attente' | 'vue' | 'erreur'>('attente');
  const [envoi, setEnvoi] = useState(false);
  const [inutilisable, setInutilisable] = useState(false);
  /** Numéro du segment voisin affiché à la place de la photo (US-209). */
  const [voisin, setVoisin] = useState<number | null>(null);
  // Lu par le clavier : deux appuis rapides sur V n'envoient qu'une décision.
  const occupe = useRef(false);
  const ouvertLe = useRef<number | null>(null);

  const afficher = useCallback(
    (lu: SegmentDetail) => {
      setSegment(lu);
      setInutilisable(lu.photoInutilisable);
      setChoix({ ...choixInitial(lu.attributs), ...brouillons.get(id) });
    },
    [id, brouillons],
  );

  useEffect(() => {
    let actif = true;
    appelApi<SegmentDetail>(`/segments/${id}`)
      .then((lu) => actif && afficher(lu))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id, afficher]);

  const modifier = (nom: CodeAttribut, valeur: string) => {
    brouillons.set(id, { ...brouillons.get(id), [nom]: valeur });
    setChoix((c) => ({ ...c, [nom]: valeur }));
  };

  /** Tout saisir à la main : on repart de menus vides, pour ne rien garder d'une proposition tirée d'une mauvaise photo. */
  const basculerPhoto = () => {
    if (!segment) return;
    brouillons.delete(id);
    setChoix(inutilisable ? choixInitial(segment.attributs) : {});
    setInutilisable(!inutilisable);
  };

  const complet = estComplet(choix);
  // Sans photo, ou avec une photo inutilisable, la saisie à la main ne demande pas d'avoir vu une image.
  const peutValider = segment !== null && complet && (image === 'vue' || inutilisable || segment.photos.length === 0) && !envoi;

  const decider = useCallback(
    async (decision: 'valider' | 'rejeter') => {
      if (!segment || occupe.current) return;
      if (decision === 'valider' && !estComplet(choix)) return;
      occupe.current = true;
      setEnvoi(true);
      setErreur(null);
      const commun = { version: segment.version, ...(ouvertLe.current === null ? {} : { dureeS: Math.round((Date.now() - ouvertLe.current) / 100) / 10 }) };
      const corps: CorpsDecision = decision === 'valider' ? { ...commun, decision, attributs: choix as Record<CodeAttribut, string>, photoInutilisable: inutilisable } : { ...commun, decision };
      try {
        const enregistre = await appelApi<SegmentDetail>(`/segments/${id}/attributes`, { methode: 'PUT', corps });
        brouillons.delete(id);
        setSegment(enregistre);
        setChoix(choixInitial(enregistre.attributs));
        surDecision(enregistre);
      } catch (e) {
        setErreur(messageErreur(e));
        // Le segment a changé entre-temps : on montre son nouvel état, avec les corrections déjà faites.
        if (e instanceof ErreurApi && e.code === 'segment_modifie') await appelApi<SegmentDetail>(`/segments/${id}`).then(afficher, () => undefined);
      } finally {
        occupe.current = false;
        setEnvoi(false);
      }
    },
    [segment, choix, inutilisable, id, brouillons, surDecision, afficher],
  );

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const action = actionClavier(e, e.target instanceof HTMLSelectElement);
      if (action?.type === 'valider') {
        e.preventDefault();
        if (peutValider) void decider('valider');
      } else if (action?.type === 'menu') {
        e.preventDefault();
        document.getElementById(`attribut-${action.nom}`)?.focus();
      }
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [peutValider, decider]);

  if (!segment) {
    return erreur ? (
      <p className="alerte" role="alert">
        {erreur}
      </p>
    ) : (
      <p className="discret">Chargement…</p>
    );
  }

  const photo = segment.photos[numeroPhoto];
  const affiche = segment.voisins.find((v) => v.numero === voisin);
  const manquants = segment.attributs.filter((a) => choix[a.nom] === undefined).length;
  return (
    <div className="validation">
      <div>
        <div className="visionneuse-image">
          {affiche ? (
            <img src={urlPhoto(affiche.photo)} alt={`Photo du segment voisin, PK ${pk(affiche.pkDebut)}`} />
          ) : !photo ? (
            <p>Pas de photo sur ce segment : saisissez les 8 attributs à la main.</p>
          ) : image === 'erreur' ? (
            <p>Image introuvable sur le serveur.</p>
          ) : (
            <img
              key={photo.id}
              src={urlPhoto(photo.id)}
              alt={photo.pk === null ? 'Photo du segment' : `Photo au PK ${pk(photo.pk)}`}
              onLoad={() => {
                ouvertLe.current ??= Date.now();
                setImage('vue');
              }}
              onError={() => setImage('erreur')}
            />
          )}
        </div>
        {affiche && (
          <p className="alerte" role="status">
            Segment voisin (PK {pk(affiche.pkDebut)} à {pk(affiche.pkFin)}), pas celui que vous contrôlez.
          </p>
        )}
        {segment.voisins.length > 0 && (
          <div className="boutons-ligne">
            {segment.voisins.map((v) => (
              <button key={v.numero} type="button" aria-pressed={v.numero === voisin} onClick={() => setVoisin(v.numero === voisin ? null : v.numero)}>
                Voisin PK {pk(v.pkDebut)}
              </button>
            ))}
          </div>
        )}
        {photo && !affiche && (
          <p className="discret">
            Photo du {new Date(photo.prisLe).toLocaleString('fr-FR')}
            {photo.capDeg !== null && ` · cap ${nombre(photo.capDeg)}°`}
            {photo.vitesseKmh !== null && ` · ${nombre(photo.vitesseKmh)} km/h`}
          </p>
        )}
        {segment.photos.length > 1 && (
          <div className="boutons-ligne">
            {segment.photos.map((p, i) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={i === numeroPhoto}
                onClick={() => {
                  if (i === numeroPhoto) return;
                  setImage('attente');
                  setNumeroPhoto(i);
                }}
              >
                Photo {i + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <table className="attributs">
          <thead>
            <tr>
              <th>Attribut</th>
              <th>Valeur</th>
              <th>Confiance</th>
              <th>Origine</th>
            </tr>
          </thead>
          <tbody>
            {segment.attributs.map((a, i) => {
              const b = badge(a, choix[a.nom], seuil, inutilisable);
              const faible = confianceFaible(a, seuil);
              return (
                <tr key={a.nom} className={b === 'a_controler' || b === 'a_saisir' ? 'a-controler' : undefined}>
                  <th scope="row">
                    <label htmlFor={`attribut-${a.nom}`}>
                      <kbd>{i + 1}</kbd> {ATTRIBUTS[a.nom].libelle}
                    </label>
                  </th>
                  <td>
                    <select id={`attribut-${a.nom}`} value={choix[a.nom] ?? ''} onChange={(e) => modifier(a.nom, e.target.value)} disabled={envoi}>
                      {choix[a.nom] === undefined && (
                        <option value="" disabled>
                          Choisir…
                        </option>
                      )}
                      {ATTRIBUTS[a.nom].valeurs.map((v) => (
                        <option key={v} value={v}>
                          {LIBELLES_VALEURS[v] ?? v}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={faible ? 'confiance-faible' : undefined}>{nombre(a.confiance, 2)}</td>
                  <td>
                    <span className={`origine origine-${b}`}>{LIBELLE_BADGE[b]}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {erreur && (
          <p className="alerte" role="alert">
            {erreur}
          </p>
        )}
        <div className="boutons-ligne">
          <button type="button" className="principal" onClick={() => void decider('valider')} disabled={!peutValider}>
            Valider le segment (V)
          </button>
          {segment.photos.length > 0 && (
            <button type="button" aria-pressed={inutilisable} onClick={basculerPhoto} disabled={envoi}>
              Photo inutilisable
            </button>
          )}
          <button type="button" onClick={() => void decider('rejeter')} disabled={envoi}>
            Rejeter
          </button>
        </div>
        {manquants > 0 && (
          <p className="discret">
            {manquants} attribut{manquants > 1 ? 's' : ''} sans valeur : à choisir avant de valider.
          </p>
        )}
        {segment.controle && (
          <p className="discret">
            {segment.statut === 'rejete' ? 'Rejeté' : 'Validé'} par {segment.controle.par} le {new Date(segment.controle.le).toLocaleString('fr-FR')}
          </p>
        )}
      </div>

      {segment.calcul && (
        <div className="validation-etoiles">
          <TableauEtoiles calcul={segment.calcul} />
        </div>
      )}
    </div>
  );
}