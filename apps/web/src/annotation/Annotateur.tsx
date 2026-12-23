/** Une image après l'autre : l'annotateur choisit les 8 attributs, sans rien voir de l'IA (IA-201). */
import {
  ATTRIBUTS,
  CODES_ATTRIBUTS,
  LIBELLES_VALEURS,
  type CorpsAnnotation,
  type ImageAnnotation,
  type ProchaineImage,
  type ValeursAttributs,
} from '@irap/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { estComplet } from '../validation/controle';
import { SAISIE_VIDE, actionSaisie, choisir, type Saisie } from './saisie';

const saisieDe = (image: ImageAnnotation | null): Saisie => (image?.attributs ? { ...SAISIE_VIDE, choix: image.attributs } : image?.propositions ? { ...SAISIE_VIDE, choix: image.propositions } : SAISIE_VIDE);

export function Annotateur({ surAvancement }: { surAvancement: (a: ProchaineImage['avancement']) => void }) {
  /** undefined : en chargement ; null : plus rien à annoter. */
  const [image, setImage] = useState<ImageAnnotation | null | undefined>(undefined);
  const [saisie, setSaisie] = useState<Saisie>(SAISIE_VIDE);
  const [etatImage, setEtatImage] = useState<'attente' | 'vue' | 'erreur'>('attente');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  /** Images déjà traitées depuis l'ouverture de l'écran, pour y revenir. */
  const [passees, setPassees] = useState<string[]>([]);
  const [dernieres, setDernieres] = useState<ValeursAttributs | null>(null);
  const occupe = useRef(false);
  /** IA-206 : pré-remplissage, désactivé par défaut pour que l'annotateur ne soit pas influencé. */
  const [preRemplir, setPreRemplir] = useState(false);
  const ouverteLe = useRef<number | null>(null);

  const afficher = useCallback((i: ImageAnnotation | null) => {
    ouverteLe.current = null;
    setEtatImage('attente');
    setSaisie(saisieDe(i));
    setImage(i);
  }, []);

  useEffect(() => {
    let actif = true;
    appelApi<ProchaineImage>(`/annotation/next${preRemplir ? '?pre=1' : ''}`)
      .then((r) => {
        if (!actif) return;
        afficher(r.image);
        surAvancement(r.avancement);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [afficher, surAvancement, preRemplir]);

  /** Une seule action à la fois : deux appuis rapides n'enregistrent qu'une image. */
  const executer = useCallback(async (action: () => Promise<void>) => {
    if (occupe.current) return;
    occupe.current = true;
    setEnvoi(true);
    setErreur(null);
    try {
      await action();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      occupe.current = false;
      setEnvoi(false);
    }
  }, []);

  const decider = useCallback(
    (decision: 'annoter' | 'ecarter') =>
      executer(async () => {
        if (!image) return;
        let corps: CorpsAnnotation = { decision: 'ecarter' };
        if (decision === 'annoter') {
          if (!estComplet(saisie.choix)) return;
          // Une image revue n'a pas de temps : il fausserait la moyenne du codage à la main.
          const mesurable = image.statut === 'a_annoter' && ouverteLe.current !== null;
          corps = {
            decision,
            attributs: saisie.choix,
            ...(image.propositions ? { preAnnotee: true } : {}),
            ...(mesurable ? { dureeS: Math.round((Date.now() - ouverteLe.current!) / 100) / 10 } : {}),
          };
        }
        await appelApi(`/annotation/images/${image.id}`, { methode: 'PUT', corps });
        if (corps.decision === 'annoter') setDernieres(corps.attributs);
        setPassees((p) => [...p.filter((id) => id !== image.id), image.id]);
        const suivante = await appelApi<ProchaineImage>(`/annotation/next${preRemplir ? '?pre=1' : ''}`);
        surAvancement(suivante.avancement);
        afficher(suivante.image);
      }),
    [executer, image, saisie, surAvancement, afficher, preRemplir],
  );

  const precedente = useCallback(
    () =>
      executer(async () => {
        const id = passees.at(-1);
        if (id === undefined) return;
        const i = await appelApi<ImageAnnotation>(`/annotation/images/${id}`);
        setPassees((p) => p.slice(0, -1));
        afficher(i);
      }),
    [executer, passees, afficher],
  );

  const reprendre = useCallback(() => {
    if (dernieres) setSaisie((s) => ({ ...s, choix: dernieres }));
  }, [dernieres]);

  const peutEnregistrer = etatImage === 'vue' && estComplet(saisie.choix) && !envoi;

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (!image && e.key !== 'ArrowLeft') return;
      const action = actionSaisie(e, saisie);
      if (!action) return;
      e.preventDefault();
      if (action.type === 'saisie') setSaisie(action.saisie);
      else if (action.type === 'reprendre') reprendre();
      else if (action.type === 'precedente') void precedente();
      else if (peutEnregistrer) void decider('annoter');
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [image, saisie, reprendre, precedente, peutEnregistrer, decider]);

  const alerte = erreur && (
    <p className="alerte" role="alert">
      {erreur}
    </p>
  );
  const boutonPrecedente = (
    <button type="button" onClick={() => void precedente()} disabled={envoi || passees.length === 0}>
      ← Précédente
    </button>
  );
  if (image === undefined) return alerte || <p className="discret">Chargement…</p>;
  if (image === null) {
    return (
      <>
        {alerte}
        <p className="ecart-ok" role="status">
          Aucune image à annoter pour le moment. Pour en ajouter : <code>npm run importer-images</code>.
        </p>
        {boutonPrecedente}
      </>
    );
  }

  return (
    <div className="validation">
      <div>
        <div className="visionneuse-image">
          {etatImage === 'erreur' ? (
            <p>Image introuvable sur le serveur.</p>
          ) : (
            <img
              key={image.id}
              src={`/api/v1/annotation/images/${image.id}/file`}
              alt={`Image ${image.fichier}`}
              onLoad={() => {
                ouverteLe.current ??= Date.now();
                setEtatImage('vue');
              }}
              onError={() => setEtatImage('erreur')}
            />
          )}
        </div>
        <p className="discret nom-image">{image.fichier}</p>
      </div>

      <div>
        <table className="attributs annotation">
          <tbody>
            {CODES_ATTRIBUTS.map((nom) => (
              <tr key={nom} className={nom === saisie.actif ? 'attribut-actif' : undefined}>
                <th scope="row">{ATTRIBUTS[nom].libelle}</th>
                <td>
                  <div className="valeurs" role="group" aria-label={ATTRIBUTS[nom].libelle}>
                    {ATTRIBUTS[nom].valeurs.map((v, i) => (
                      <button key={v} type="button" aria-pressed={saisie.choix[nom] === v} onClick={() => setSaisie((s) => choisir(s, nom, v))}>
                        <kbd>{i + 1}</kbd> {LIBELLES_VALEURS[v] ?? v}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <label>
            <input type="checkbox" checked={preRemplir} onChange={(e) => setPreRemplir(e.target.checked)} disabled={envoi} /> pré-remplir avec les modèles
            (IA-206)
          </label>
        </p>
        {image.propositions && (
          <p className="alerte" role="status">
            {Object.keys(image.propositions).length} valeur(s) pré-remplie(s) : vérifiez chacune avant d'enregistrer.
          </p>
        )}
        {alerte}
        <div className="boutons-ligne boutons-annotation">
          <button type="button" className="principal" onClick={() => void decider('annoter')} disabled={!peutEnregistrer}>
            Enregistrer (V)
          </button>
          <button type="button" onClick={reprendre} disabled={envoi || !dernieres}>
            Comme la dernière (R)
          </button>
          <button type="button" onClick={() => void decider('ecarter')} disabled={envoi}>
            Écarter
          </button>
          {boutonPrecedente}
        </div>
        <p className="discret">
          Clavier : <kbd>1</kbd> à <kbd>3</kbd> choisir la valeur de l'attribut surligné · <kbd>↑</kbd> <kbd>↓</kbd> changer d'attribut · <kbd>←</kbd>{' '}
          image précédente. « Écarter » : image illisible, ou qui ne montre pas une route.
        </p>
      </div>
    </div>
  );
}