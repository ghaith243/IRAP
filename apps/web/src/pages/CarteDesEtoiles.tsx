/**
 * Carte des étoiles d'une campagne : chaque segment de 100 m dans la couleur de ses étoiles (F3.3, US-303), et la liste
 * des segments à 1 ou 2 étoiles (F3.5, US-305).
 */
import { CATEGORIES_USAGERS, LIBELLES_CATEGORIE, type CampagneDetail, type CarteEtoiles, type CategorieUsagers } from '@irap/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { appelApi } from '../api';
import { dateFr } from '../campagnes/libelles';
import { messageErreur } from '../erreurs';
import { AvancementKilometres } from '../etoiles/AvancementKilometres';
import { CentrerSur } from '../etoiles/CentrerSur';
import { PanneauSegment } from '../etoiles/PanneauSegment';
import { StatistiquesEtoiles } from '../etoiles/StatistiquesEtoiles';
import { TempsGagne } from '../etoiles/TempsGagne';
import { SegmentsDangereux } from '../etoiles/SegmentsDangereux';
import { NIVEAUX, compterNiveaux, couleurDe, libelleDe, niveauDe } from '../etoiles/carte';
import { pk } from '../format';
import { Carte, type LigneCarte } from '../routes/Carte';

export function CarteDesEtoiles() {
  const { id } = useParams();
  const [detail, setDetail] = useState<CampagneDetail | null>(null);
  const [carte, setCarte] = useState<CarteEtoiles | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [categorie, setCategorie] = useState<CategorieUsagers>('occupants');
  const [choisi, setChoisi] = useState<string | null>(null);
  const [touteLaRoute, setTouteLaRoute] = useState(false);
  /** Segment choisi dans la liste : la carte va dessus. `fois` change à chaque clic, même sur le même segment. */
  const [cible, setCible] = useState<{ id: string; fois: number } | null>(null);
  const haut = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let actif = true;
    Promise.all([appelApi<CampagneDetail>(`/campaigns/${id}`), appelApi<CarteEtoiles>(`/campaigns/${id}/stars`)])
      .then(([d, c]) => {
        if (!actif) return;
        setDetail(d);
        setCarte(c);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id]);

  const lignes = useMemo(
    () =>
      (carte?.features ?? []).map(({ geometry, properties: p }): LigneCarte => {
        const niveau = niveauDe(p, categorie);
        return {
          cle: p.id,
          coordinates: geometry.coordinates,
          couleur: couleurDe(niveau),
          epaisseur: p.id === choisi ? 14 : niveau === 'incomplet' ? 3 : 7,
          pointille: niveau === 'incomplet',
          infobulle: `PK ${pk(p.pkDebut)} à ${pk(p.pkFin)} : ${libelleDe(niveau).toLowerCase()}`,
          surClic: () => setChoisi(p.id),
        };
      }),
    [carte, categorie, choisi],
  );
  const notes = useMemo(() => (carte?.features ?? []).map((f) => f.properties).filter((p) => p.etoiles !== null), [carte]);
  const comptes = useMemo(() => compterNiveaux((carte?.features ?? []).map((f) => f.properties), categorie), [carte, categorie]);
  // Quelques segments notés sur 25 km seraient invisibles : la carte s'ouvre sur eux.
  const aCadrer = useMemo(() => {
    const ids = new Set(notes.map((p) => p.id));
    return touteLaRoute || ids.size === 0 ? lignes : lignes.filter((l) => ids.has(l.cle));
  }, [lignes, notes, touteLaRoute]);

  const montrer = useCallback((segment: string) => {
    setChoisi(segment);
    setCible((c) => ({ id: segment, fois: (c?.fois ?? 0) + 1 }));
    haut.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  const geometrieCible = carte?.features.find((f) => f.properties.id === cible?.id)?.geometry;

  const retour = (
    <p>
      <Link to="/etoiles">← Étoiles des campagnes</Link>
    </p>
  );
  if (erreur) {
    return (
      <section>
        {retour}
        <p className="alerte" role="alert">
          {erreur}
        </p>
      </section>
    );
  }
  if (!detail || !carte) return <p className="discret">Chargement…</p>;

  const position = notes.findIndex((p) => p.id === choisi);
  return (
    <section>
      {retour}
      <h1>
        {detail.route.nom} · {detail.campagne.sens}
      </h1>
      <p className="discret">
        {dateFr(detail.campagne.date)} · {notes.length} segment{notes.length > 1 ? 's' : ''} noté{notes.length > 1 ? 's' : ''} sur {carte.features.length}
        {detail.etoiles.aRecalculer && <span className="envoi-echec"> · à recalculer par l'administrateur</span>}
      </p>

      <AvancementKilometres campagne={detail.campagne.id} />

      <div className="boutons-ligne choix-categorie" role="group" aria-label="Catégorie d'usagers">
        {CATEGORIES_USAGERS.map((c) => (
          <button key={c} type="button" aria-pressed={c === categorie} onClick={() => setCategorie(c)}>
            {LIBELLES_CATEGORIE[c]}
          </button>
        ))}
      </div>

      <div className="carte-etoiles" ref={haut}>
        <div>
          <Carte lignes={lignes} aCadrer={aCadrer} hauteur={480}>
            {cible && geometrieCible && <CentrerSur coordinates={geometrieCible.coordinates} fois={cible.fois} />}
          </Carte>
          <ul className="legende" data-testid="legende">
            {NIVEAUX.map((n) => (
              <li key={n.niveau}>
                <span
                  className="pastille-couleur"
                  style={
                    n.niveau === 'incomplet'
                      ? { height: 0, borderRadius: 0, borderTop: `3px dashed ${n.couleur}` }
                      : { background: n.couleur }
                  }
                />
                {n.libelle} ({comptes.get(n.niveau)})
              </li>
            ))}
          </ul>
          {notes.length > 0 && notes.length < carte.features.length && (
            <button type="button" onClick={() => setTouteLaRoute(!touteLaRoute)}>
              {touteLaRoute ? 'Voir les segments notés' : 'Voir toute la route'}
            </button>
          )}
        </div>
        <div>
          {notes.length > 0 && (
            <div className="boutons-ligne">
              <button type="button" onClick={() => setChoisi(notes[position - 1]!.id)} disabled={position <= 0}>
                ← Précédent
              </button>
              <button type="button" onClick={() => setChoisi(notes[position + 1]!.id)} disabled={position >= notes.length - 1}>
                {position < 0 ? 'Premier segment noté' : 'Suivant →'}
              </button>
            </div>
          )}
          {choisi ? <PanneauSegment key={choisi} id={choisi} categorie={categorie} /> : <p className="discret">Cliquez sur un segment de la carte pour voir sa photo et son calcul.</p>}
        </div>
      </div>

      <StatistiquesEtoiles campagne={detail.campagne.id} />
      <TempsGagne campagne={detail.campagne.id} />

      <SegmentsDangereux key={categorie} campagne={detail.campagne.id} categorie={categorie} choisi={choisi} montrer={montrer} />
    </section>
  );
}
