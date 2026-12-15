/** Nouvelle route (US-103) : nom, classe, PK et tracé GeoJSON déposé, avec aperçu et écart de longueur avant d'enregistrer. */
import {
  CLASSES_ROUTE,
  ECART_LONGUEUR_MAX,
  ecartLongueur,
  longueurTraceKm,
  type ClasseRoute,
  type CorpsNouvelleRoute,
  type LigneGeoJSON,
  type RouteDetail,
} from '@irap/shared';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { appelApi } from '../../api';
import { messageErreur, nombreOuNull } from '../../erreurs';
import { nombre } from '../../format';
import { Carte } from '../../routes/Carte';
import { ZoneGeoJson } from '../../routes/ZoneGeoJson';

/** L'écart entre le tracé déposé et l'étendue des PK, tel que l'API le jugera. */
export function ComparaisonLongueur({ ligne, pkDebut, pkFin }: { ligne: LigneGeoJSON; pkDebut: number | null; pkFin: number | null }) {
  const longueur = longueurTraceKm(ligne.coordinates);
  if (pkDebut === null || pkFin === null || pkFin <= pkDebut) {
    return <p>Longueur du tracé : {nombre(longueur, 3)} km. Indiquez les PK de début et de fin pour la comparer.</p>;
  }
  const ecart = ecartLongueur(longueur, pkDebut, pkFin);
  const ok = ecart <= ECART_LONGUEUR_MAX;
  return (
    <p className={ok ? 'ecart-ok' : 'alerte'} role={ok ? 'status' : 'alert'} data-testid="ecart-longueur">
      Longueur du tracé : <strong>{nombre(longueur, 3)} km</strong> · longueur attendue (PK) : {nombre(pkFin - pkDebut, 3)} km · écart :{' '}
      <strong>{nombre(ecart * 100, 1)} %</strong> {ok ? `(au plus ${ECART_LONGUEUR_MAX * 100} % : accepté)` : `(plus de ${ECART_LONGUEUR_MAX * 100} % : refusé)`}
    </p>
  );
}

export function NouvelleRoute() {
  const navigate = useNavigate();
  const [nom, setNom] = useState('');
  const [classe, setClasse] = useState<ClasseRoute>('RN');
  const [pkDebut, setPkDebut] = useState('');
  const [pkFin, setPkFin] = useState('');
  const [ligne, setLigne] = useState<LigneGeoJSON | null>(null);
  const [fichier, setFichier] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const debut = nombreOuNull(pkDebut);
  const fin = nombreOuNull(pkFin);
  const pkValides = debut !== null && fin !== null && debut >= 0 && fin > debut;
  const ecartOk = ligne !== null && pkValides && ecartLongueur(longueurTraceKm(ligne.coordinates), debut, fin) <= ECART_LONGUEUR_MAX;
  const pret = nom.trim() !== '' && pkValides && ecartOk;

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!ligne || debut === null || fin === null) return;
    setErreur(null);
    setEnvoi(true);
    try {
      const corps: CorpsNouvelleRoute = { nom, classe, pkDebut: debut, pkFin: fin, trace: ligne };
      const route = await appelApi<RouteDetail>('/routes', { methode: 'POST', corps });
      navigate(`/admin/routes/${route.id}`, { replace: true });
    } catch (err) {
      setErreur(messageErreur(err));
      setEnvoi(false);
    }
  }

  return (
    <section>
      <p>
        <Link to="/admin/routes">← Routes</Link>
      </p>
      <h1>Nouvelle route</h1>
      <form className="formulaire-compte formulaire-large" onSubmit={soumettre} noValidate>
        <label htmlFor="route-nom">Nom</label>
        <input id="route-nom" value={nom} onChange={(e) => setNom(e.target.value)} autoFocus placeholder="RN19" />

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
            <input id="route-pk-debut" inputMode="decimal" value={pkDebut} onChange={(e) => setPkDebut(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label htmlFor="route-pk-fin">PK de fin (km)</label>
            <input id="route-pk-fin" inputMode="decimal" value={pkFin} onChange={(e) => setPkFin(e.target.value)} placeholder="10.4" />
          </div>
        </div>
        {debut !== null && fin !== null && fin <= debut && <p className="alerte">Le PK de fin doit être supérieur au PK de début.</p>}

        <p>Tracé</p>
        <ZoneGeoJson
          nomFichier={fichier}
          onLigne={(l, nomFichier) => {
            setLigne(l);
            setFichier(nomFichier);
          }}
        />
        {ligne && (
          <>
            <ComparaisonLongueur ligne={ligne} pkDebut={debut} pkFin={fin} />
            <Carte lignes={[{ cle: 'apercu', coordinates: ligne.coordinates, couleur: ecartOk || !pkValides ? '#12406b' : '#b3261e', epaisseur: 5 }]} />
          </>
        )}

        {erreur && (
          <p className="alerte" role="alert">
            {erreur}
          </p>
        )}
        <div className="boutons-ligne">
          <button type="submit" className="principal" disabled={!pret || envoi}>
            {envoi ? 'Enregistrement…' : 'Enregistrer la route'}
          </button>
          <Link className="bouton" to="/admin/routes">
            Annuler
          </Link>
        </div>
        {!pret && ligne && <p className="discret">L'enregistrement est possible quand le nom, les PK et un écart de longueur d'au plus 2 % sont valides.</p>}
      </form>
    </section>
  );
}
