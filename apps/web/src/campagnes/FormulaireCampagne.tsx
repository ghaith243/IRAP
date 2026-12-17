/** Formulaire d'une campagne : création et modification (US-105). */
import {
  PAS_PHOTO_DEFAUT_KM,
  PAS_PHOTO_MAX_KM,
  PAS_PHOTO_MIN_KM,
  SENS,
  erreursEtendue,
  photosAttendues,
  type CorpsModificationCampagne,
  type CorpsNouvelleCampagne,
  type ReponseCampagne,
  type Sens,
} from '@irap/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../api';
import { messageErreur, nombreOuNull } from '../erreurs';
import { nombre, pk } from '../format';
import { LIBELLE_SENS_LONG, aujourdhui } from './libelles';
import type { References } from './references';

export interface ValeursCampagne {
  id: string;
  routeId: string;
  sens: Sens;
  pkDebut: number;
  pkFin: number;
  /** Jour au format AAAA-MM-JJ. */
  date: string;
  vehicule: string;
  pasPhotoKm: number;
  collecteur: { id: string; nom: string };
}

export function FormulaireCampagne({
  references,
  campagne,
  termine,
  annuler,
}: {
  references: References;
  /** Absent : création. */
  campagne?: ValeursCampagne;
  termine: (reponse: ReponseCampagne) => void;
  annuler: () => void;
}) {
  const [routeId, setRouteId] = useState(campagne?.routeId ?? '');
  const [sens, setSens] = useState<Sens>(campagne?.sens ?? 'aller');
  const [pkDebut, setPkDebut] = useState(campagne ? pk(campagne.pkDebut) : '');
  const [pkFin, setPkFin] = useState(campagne ? pk(campagne.pkFin) : '');
  const [date, setDate] = useState(campagne?.date ?? aujourdhui());
  const [vehicule, setVehicule] = useState(campagne?.vehicule ?? '');
  const [pas, setPas] = useState(String(campagne?.pasPhotoKm ?? PAS_PHOTO_DEFAUT_KM).replace('.', ','));
  const [collecteurId, setCollecteurId] = useState(campagne?.collecteur.id ?? '');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const route = references.routes.find((r) => r.id === routeId);
  const pasKm = nombreOuNull(pas);
  const pasValide = pasKm !== null && pasKm >= PAS_PHOTO_MIN_KM && pasKm <= PAS_PHOTO_MAX_KM;
  const debutKm = nombreOuNull(pkDebut);
  const finKm = nombreOuNull(pkFin);
  const etendue = debutKm !== null && finKm !== null ? { pkDebut: debutKm, pkFin: finKm } : null;
  const erreursPk = !route ? null : etendue ? erreursEtendue(etendue, route) : { pkDebut: 'Le PK de début et le PK de fin sont obligatoires' };
  const pkValides = route !== undefined && etendue !== null && erreursPk === null;
  const attendues = pkValides && pasValide ? photosAttendues(etendue, pasKm) : null;
  // Le collecteur actuel reste proposé même si son compte a été désactivé depuis.
  const collecteurs =
    campagne && !references.collecteurs.some((c) => c.id === campagne.collecteur.id)
      ? [...references.collecteurs, { id: campagne.collecteur.id, nom: `${campagne.collecteur.nom} (désactivé)` }]
      : references.collecteurs;
  const complet = routeId !== '' && collecteurId !== '' && date !== '' && pasValide && pkValides;

  /** Une nouvelle route propose toute sa longueur. */
  function choisirRoute(id: string) {
    setRouteId(id);
    const choisie = references.routes.find((r) => r.id === id);
    setPkDebut(choisie ? pk(choisie.pkDebut) : '');
    setPkFin(choisie ? pk(choisie.pkFin) : '');
  }

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!complet || pasKm === null || etendue === null) return;
    setErreur(null);
    setEnvoi(true);
    try {
      if (campagne) {
        // On n'envoie que ce qui a changé.
        const corps: CorpsModificationCampagne = {};
        if (routeId !== campagne.routeId) corps.route = routeId;
        if (sens !== campagne.sens) corps.sens = sens;
        if (corps.route !== undefined || etendue.pkDebut !== campagne.pkDebut) corps.pkDebut = etendue.pkDebut;
        if (corps.route !== undefined || etendue.pkFin !== campagne.pkFin) corps.pkFin = etendue.pkFin;
        if (date !== campagne.date) corps.date = date;
        if (vehicule.trim() !== campagne.vehicule) corps.vehicule = vehicule.trim();
        if (pasKm !== campagne.pasPhotoKm) corps.pasPhotoKm = pasKm;
        if (collecteurId !== campagne.collecteur.id) corps.collecteur = collecteurId;
        if (Object.keys(corps).length === 0) return annuler();
        termine(await appelApi<ReponseCampagne>(`/campaigns/${campagne.id}`, { methode: 'PATCH', corps }));
      } else {
        const corps: CorpsNouvelleCampagne = { route: routeId, sens, ...etendue, date, vehicule: vehicule.trim(), pasPhotoKm: pasKm, collecteur: collecteurId };
        termine(await appelApi<ReponseCampagne>('/campaigns', { methode: 'POST', corps }));
      }
    } catch (err) {
      setErreur(messageErreur(err));
      setEnvoi(false);
    }
  }

  return (
    <form className="formulaire-compte" onSubmit={soumettre} noValidate aria-label={campagne ? 'Modifier la campagne' : 'Nouvelle campagne'}>
      <label htmlFor="campagne-route">Route</label>
      <select id="campagne-route" value={routeId} onChange={(e) => choisirRoute(e.target.value)}>
        <option value="">— Choisir une route —</option>
        {references.routes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nom} (PK {nombre(r.pkDebut, 1)} à {nombre(r.pkFin, 1)})
          </option>
        ))}
      </select>
      {route && !route.tronconsComplets && (
        <p className="alerte" role="status" data-testid="alerte-troncons">
          Les tronçons de cette route sont incomplets : le calcul des étoiles aura besoin qu’ils couvrent toute la route. La campagne peut
          être créée, mais <Link to={`/admin/routes/${route.id}`}>complétez ses tronçons</Link> avant de calculer les étoiles.
        </p>
      )}

      <label htmlFor="campagne-pk-debut">PK de début</label>
      <input id="campagne-pk-debut" inputMode="decimal" value={pkDebut} onChange={(e) => setPkDebut(e.target.value)} disabled={!route} />
      <label htmlFor="campagne-pk-fin">PK de fin</label>
      <input id="campagne-pk-fin" inputMode="decimal" value={pkFin} onChange={(e) => setPkFin(e.target.value)} disabled={!route} />
      {erreursPk && (
        <p className="alerte" role="status" data-testid="erreur-pk">
          {Object.values(erreursPk).join(' ; ')}
        </p>
      )}

      <fieldset className="roles-choix">
        <legend>Sens</legend>
        {SENS.map((s) => (
          <label key={s}>
            <input type="radio" name="campagne-sens" value={s} checked={sens === s} onChange={() => setSens(s)} />
            {LIBELLE_SENS_LONG[s]}
          </label>
        ))}
      </fieldset>

      <label htmlFor="campagne-date">Date</label>
      <input id="campagne-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />

      <label htmlFor="campagne-vehicule">Véhicule</label>
      <input id="campagne-vehicule" value={vehicule} onChange={(e) => setVehicule(e.target.value)} maxLength={100} />

      <label htmlFor="campagne-pas">Pas entre deux photos (km)</label>
      <input id="campagne-pas" inputMode="decimal" value={pas} onChange={(e) => setPas(e.target.value)} />
      <p className={pasValide ? 'discret' : 'alerte'} data-testid="photos-attendues">
        {!pasValide
          ? `Le pas va de ${nombre(PAS_PHOTO_MIN_KM, 2)} à ${nombre(PAS_PHOTO_MAX_KM)} km.`
          : attendues === null
            ? 'Choisissez une route et des PK valides pour connaître le nombre de photos attendues.'
            : `${nombre(attendues)} photos attendues (du PK ${pk(etendue!.pkDebut)} au PK ${pk(etendue!.pkFin)}, une photo tous les ${nombre(pasKm! * 1000)} m, plus la photo de départ).`}
      </p>

      <label htmlFor="campagne-collecteur">Collecteur</label>
      <select id="campagne-collecteur" value={collecteurId} onChange={(e) => setCollecteurId(e.target.value)}>
        <option value="">— Choisir un collecteur —</option>
        {collecteurs.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nom}
          </option>
        ))}
      </select>
      {references.collecteurs.length === 0 && (
        <p className="alerte">Aucun compte collecteur actif : créez-en un dans « Comptes » (rôle collecteur).</p>
      )}

      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      <div className="boutons-ligne">
        <button type="submit" className="principal" disabled={!complet || envoi}>
          {envoi ? 'Enregistrement…' : campagne ? 'Enregistrer' : 'Créer la campagne'}
        </button>
        <button type="button" onClick={annuler} disabled={envoi}>
          Annuler
        </button>
      </div>
    </form>
  );
}
