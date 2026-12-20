/** Saisie d'un accident à la main (US-401). */
import { GRAVITES, LIBELLES_GRAVITE, LIBELLES_USAGER, USAGERS, type AccidentLu, type CorpsAccident, type Gravite, type RouteResume, type Usager } from '@irap/shared';
import { useState, type FormEvent } from 'react';
import { appelApi } from '../api';
import { aujourdhui, dateFr } from '../campagnes/libelles';
import { messageErreur } from '../erreurs';
import { pk as ecrirePk } from '../format';

const VIDE: CorpsAccident = { route: '', date: '', pk: '', gravite: '', usager: '' };

export function FormulaireAccident({ routes, surAjout }: { routes: RouteResume[]; surAjout: () => void }) {
  const [valeurs, setValeurs] = useState<CorpsAccident>(VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ajoute, setAjoute] = useState<AccidentLu | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const changer = (c: Partial<CorpsAccident>) => setValeurs((v) => ({ ...v, ...c }));
  const route = routes.find((r) => r.id === valeurs.route);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setAjoute(null);
    setEnvoi(true);
    try {
      setAjoute(await appelApi<AccidentLu>('/accidents', { methode: 'POST', corps: valeurs }));
      // La route reste choisie : on saisit souvent plusieurs accidents de la même route.
      setValeurs({ ...VIDE, route: valeurs.route });
      surAjout();
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form className="formulaire-compte" onSubmit={soumettre} noValidate aria-label="Nouvel accident">
      <label htmlFor="accident-route">Route</label>
      <select id="accident-route" value={valeurs.route} onChange={(e) => changer({ route: e.target.value })}>
        <option value="">Choisir…</option>
        {routes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nom}
          </option>
        ))}
      </select>
      <div className="deux-colonnes">
        <div>
          <label htmlFor="accident-date">Date</label>
          <input id="accident-date" type="date" max={aujourdhui()} value={valeurs.date} onChange={(e) => changer({ date: e.target.value })} />
        </div>
        <div>
          <label htmlFor="accident-pk">PK{route && ` (de ${ecrirePk(route.pkDebut)} à ${ecrirePk(route.pkFin)})`}</label>
          <input id="accident-pk" inputMode="decimal" placeholder="12,4" value={valeurs.pk} onChange={(e) => changer({ pk: e.target.value })} />
        </div>
      </div>
      <label htmlFor="accident-gravite">Gravité</label>
      <select id="accident-gravite" value={valeurs.gravite} onChange={(e) => changer({ gravite: e.target.value as Gravite | '' })}>
        <option value="">Choisir…</option>
        {GRAVITES.map((g) => (
          <option key={g} value={g}>
            {LIBELLES_GRAVITE[g]}
          </option>
        ))}
      </select>
      <label htmlFor="accident-usager">Usager impliqué</label>
      <select id="accident-usager" value={valeurs.usager} onChange={(e) => changer({ usager: e.target.value as Usager | '' })}>
        <option value="">Choisir…</option>
        {USAGERS.map((u) => (
          <option key={u} value={u}>
            {LIBELLES_USAGER[u]}
          </option>
        ))}
      </select>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {ajoute && (
        <p className="ecart-ok" role="status">
          Accident du {dateFr(ajoute.date)} enregistré : {ajoute.route.nom}, PK {ecrirePk(ajoute.pk)}.
        </p>
      )}
      <div className="boutons-ligne">
        <button type="submit" className="principal" disabled={envoi}>
          {envoi ? 'Enregistrement…' : "Enregistrer l'accident"}
        </button>
      </div>
    </form>
  );
}
