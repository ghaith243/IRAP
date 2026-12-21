/** Fiche d'une route (US-103) : informations, modification, suppression. */
import {
  CLASSES_ROUTE,
  ECART_LONGUEUR_MAX,
  ecartLongueur,
  longueurTraceKm,
  type ClasseRoute,
  type CorpsModificationRoute,
  type LigneGeoJSON,
  type RouteDetail,
} from '@irap/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErreurApi, appelApi } from '../../api';
import { messageErreur, nombreOuNull } from '../../erreurs';
import { nombre } from '../../format';
import { Carte } from '../../routes/Carte';
import { ZoneGeoJson } from '../../routes/ZoneGeoJson';
import { SectionsRoute } from '../../risque/SectionsRoute';
import { TraficRoute } from '../../trafic/TraficRoute';
import { EditeurTroncons } from './EditeurTroncons';
import { ComparaisonLongueur } from './NouvelleRoute';

function FormulaireModification({
  route,
  annuler,
  termine,
}: {
  route: RouteDetail;
  annuler: () => void;
  termine: (r: RouteDetail) => void;
}) {
  const [nom, setNom] = useState(route.nom);
  const [classe, setClasse] = useState<ClasseRoute>(route.classe);
  const [pkDebut, setPkDebut] = useState(String(route.pkDebut));
  const [pkFin, setPkFin] = useState(String(route.pkFin));
  const [ligne, setLigne] = useState<LigneGeoJSON | null>(null);
  const [fichier, setFichier] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const figee = route.nbCampagnes > 0;
  const debut = nombreOuNull(pkDebut);
  const fin = nombreOuNull(pkFin);
  const pkValides = debut !== null && fin !== null && debut >= 0 && fin > debut;
  const pkChanges = debut !== route.pkDebut || fin !== route.pkFin;
  const traceControlee = ligne ?? route.trace;
  const ecartOk = pkValides && ecartLongueur(longueurTraceKm(traceControlee.coordinates), debut, fin) <= ECART_LONGUEUR_MAX;
  const geometrieTouchee = ligne !== null || pkChanges;
  const modifie = nom.trim() !== route.nom || classe !== route.classe || geometrieTouchee;
  const pret = nom.trim() !== '' && pkValides && modifie && (!geometrieTouchee || ecartOk);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    // Seuls les champs modifiés partent : le tracé et les PK sont refusés par l'API dès qu'une campagne existe.
    const corps: CorpsModificationRoute = {};
    if (nom.trim() !== route.nom) corps.nom = nom;
    if (classe !== route.classe) corps.classe = classe;
    if (debut !== route.pkDebut) corps.pkDebut = debut!;
    if (fin !== route.pkFin) corps.pkFin = fin!;
    if (ligne) corps.trace = ligne;
    try {
      termine(await appelApi<RouteDetail>(`/routes/${route.id}`, { methode: 'PATCH', corps }));
    } catch (err) {
      setErreur(messageErreur(err));
      setEnvoi(false);
    }
  }

  return (
    <form className="formulaire-compte formulaire-large" onSubmit={soumettre} noValidate aria-label="Modifier la route">
      <h2>Modifier la route</h2>
      <label htmlFor="route-nom">Nom</label>
      <input id="route-nom" value={nom} onChange={(e) => setNom(e.target.value)} />
      <label htmlFor="route-classe">Classe</label>
      <select id="route-classe" value={classe} onChange={(e) => setClasse(e.target.value as ClasseRoute)}>
        {CLASSES_ROUTE.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <div className="deux-colonnes">
        <div>
          <label htmlFor="route-pk-debut">PK de début (km)</label>
          <input id="route-pk-debut" inputMode="decimal" value={pkDebut} disabled={figee} onChange={(e) => setPkDebut(e.target.value)} />
        </div>
        <div>
          <label htmlFor="route-pk-fin">PK de fin (km)</label>
          <input id="route-pk-fin" inputMode="decimal" value={pkFin} disabled={figee} onChange={(e) => setPkFin(e.target.value)} />
        </div>
      </div>
      {figee ? (
        <p className="discret">
          Le tracé et les PK ne sont plus modifiables : {route.nbCampagnes} campagne{route.nbCampagnes > 1 ? 's existent' : ' existe'} sur cette route.
        </p>
      ) : (
        <>
          <p>Remplacer le tracé (facultatif)</p>
          <ZoneGeoJson nomFichier={fichier} libelle="Déposez ici un nouveau fichier GeoJSON" onLigne={(l, n) => { setLigne(l); setFichier(n); }} />
          {(ligne || pkChanges) && <ComparaisonLongueur ligne={traceControlee} pkDebut={debut} pkFin={fin} />}
          {ligne && <Carte hauteur={260} lignes={[{ cle: 'apercu', coordinates: ligne.coordinates, couleur: '#12406b', epaisseur: 5 }]} />}
        </>
      )}
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      <div className="boutons-ligne">
        <button type="submit" className="principal" disabled={!pret || envoi}>
          {envoi ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <button type="button" onClick={annuler} disabled={envoi}>
          Annuler
        </button>
      </div>
    </form>
  );
}

export function FicheRoute() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [modification, setModification] = useState(false);
  const [suppression, setSuppression] = useState(false);

  useEffect(() => {
    let actif = true;
    appelApi<RouteDetail>(`/routes/${id}`)
      .then((r) => actif && setRoute(r))
      .catch((e: unknown) => actif && setErreur(e instanceof ErreurApi && e.statut === 404 ? 'Route introuvable.' : messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [id]);

  async function supprimer() {
    if (!route) return;
    if (!window.confirm(`Supprimer la route « ${route.nom} » avec ses tronçons ? Cette action est définitive.`)) return;
    setSuppression(true);
    setErreur(null);
    try {
      await appelApi(`/routes/${route.id}`, { methode: 'DELETE' });
      navigate('/admin/routes', { replace: true });
    } catch (e) {
      setErreur(messageErreur(e));
      setSuppression(false);
    }
  }

  if (!route) {
    return (
      <section>
        <p>
          <Link to="/admin/routes">← Routes</Link>
        </p>
        {erreur ? (
          <p className="alerte" role="alert">
            {erreur}
          </p>
        ) : (
          <p className="discret">Chargement…</p>
        )}
      </section>
    );
  }

  const aDesCampagnes = route.nbCampagnes > 0;
  return (
    <section>
      <p>
        <Link to="/admin/routes">← Routes</Link>
      </p>
      <h1>
        {route.nom}
        {route.demo && <span className="badge badge-demo">démo</span>}
      </h1>
      <dl className="fiche-infos">
        <dt>Classe</dt>
        <dd>{route.classe}</dd>
        <dt>PK</dt>
        <dd>
          {nombre(route.pkDebut, 3)} à {nombre(route.pkFin, 3)} ({nombre(route.pkFin - route.pkDebut, 3)} km attendus)
        </dd>
        <dt>Longueur du tracé</dt>
        <dd>
          {nombre(route.longueurTraceKm, 3)} km (écart {nombre(route.ecartLongueur * 100, 1)} %)
        </dd>
        <dt>Campagnes</dt>
        <dd>{route.nbCampagnes}</dd>
      </dl>

      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}

      {modification ? (
        <FormulaireModification
          route={route}
          annuler={() => setModification(false)}
          termine={(r) => {
            setRoute(r);
            setModification(false);
          }}
        />
      ) : (
        <div className="boutons-ligne">
          <button type="button" onClick={() => setModification(true)}>
            Modifier
          </button>
          <button
            type="button"
            className="danger"
            onClick={supprimer}
            disabled={aDesCampagnes || suppression}
            title={aDesCampagnes ? `Impossible : ${route.nbCampagnes} campagne${route.nbCampagnes > 1 ? 's existent' : ' existe'} sur cette route` : undefined}
          >
            {suppression ? 'Suppression…' : 'Supprimer'}
          </button>
        </div>
      )}
      {aDesCampagnes && !modification && (
        <p className="discret">La route ne peut pas être supprimée tant qu'elle a des campagnes.</p>
      )}

      <EditeurTroncons key={route.id} route={route} surEnregistre={setRoute} />

      <TraficRoute key={`trafic-${route.id}`} route={route} />

      <SectionsRoute key={`sections-${route.id}-${route.pkDebut}-${route.pkFin}`} route={route} />
    </section>
  );
}
