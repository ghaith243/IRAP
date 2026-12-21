/** TMJA d'une route : mesures par année, pour toute la route ou une portion (F4.3, US-403). */
import { ANNEE_TMJA_MIN, type CorpsTrafic, type MesureTrafic, type RouteDetail } from '@irap/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { pk } from '../format';

const VIDE = { tmja: '', annee: '', pkDebut: '', pkFin: '' };
const portion = (m: Pick<MesureTrafic, 'pkDebut' | 'pkFin'>) => (m.pkDebut === null || m.pkFin === null ? 'Toute la route' : `PK ${pk(m.pkDebut)} à ${pk(m.pkFin)}`);

export function TraficRoute({ route }: { route: RouteDetail }) {
  const [mesures, setMesures] = useState<MesureTrafic[] | null>(null);
  const [valeurs, setValeurs] = useState(VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const changer = (c: Partial<typeof VIDE>) => setValeurs((v) => ({ ...v, ...c }));

  const relire = useCallback(() => {
    appelApi<MesureTrafic[]>(`/traffic?route=${route.id}`)
      .then(setMesures)
      .catch((e: unknown) => setErreur(messageErreur(e)));
  }, [route.id]);
  useEffect(relire, [relire]);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    const corps: CorpsTrafic = { route: route.id, ...valeurs };
    try {
      await appelApi<MesureTrafic>('/traffic', { methode: 'POST', corps });
      setValeurs(VIDE);
      relire();
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setEnvoi(false);
    }
  }

  async function supprimer(m: MesureTrafic) {
    if (!window.confirm(`Supprimer le TMJA de ${m.annee} (${portion(m).toLowerCase()}) ?`)) return;
    try {
      await appelApi(`/traffic/${m.id}`, { methode: 'DELETE' });
      relire();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <section data-testid="trafic">
      <h2>Trafic (TMJA)</h2>
      <p className="discret">
        Nombre moyen de véhicules par jour, avec l'année de mesure. Il sert au risque rapporté au trafic. Pour une période d'analyse, la plateforme retient la
        mesure la plus récente dans la période, sinon la plus proche ; une mesure d'une portion passe avant celle de toute la route.
      </p>
      {mesures?.length === 0 && <p className="discret">Aucun TMJA : seule la densité d'accidents pourra être calculée sur cette route.</p>}
      {mesures && mesures.length > 0 && (
        <div className="defile">
          <table className="comptes tableau-cartes">
            <thead>
              <tr>
                <th>Année</th>
                <th>Portion</th>
                <th>TMJA (véhicules/jour)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {mesures.map((m) => (
                <tr key={m.id}>
                  <td data-libelle="Année">{m.annee}</td>
                  <td data-libelle="Portion">
                    {portion(m)}
                    {m.source === 'fictif' && <span className="badge badge-demo">Fictif</span>}
                  </td>
                  <td data-libelle="TMJA">{m.tmja.toLocaleString('fr-FR')}</td>
                  <td>
                    <button type="button" onClick={() => void supprimer(m)}>
                      Supprimer
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className="formulaire-compte" onSubmit={soumettre} noValidate aria-label="Nouveau TMJA">
        <div className="deux-colonnes">
          <div>
            <label htmlFor="trafic-tmja">TMJA (véhicules/jour)</label>
            <input id="trafic-tmja" inputMode="numeric" placeholder="6000" value={valeurs.tmja} onChange={(e) => changer({ tmja: e.target.value })} />
          </div>
          <div>
            <label htmlFor="trafic-annee">Année de mesure</label>
            <input
              id="trafic-annee"
              type="number"
              min={ANNEE_TMJA_MIN}
              max={new Date().getFullYear()}
              placeholder="2021"
              value={valeurs.annee}
              onChange={(e) => changer({ annee: e.target.value })}
            />
          </div>
        </div>
        <p className="discret">Portion (facultatif) : laissez les deux PK vides si la mesure vaut pour toute la route.</p>
        <div className="deux-colonnes">
          <div>
            <label htmlFor="trafic-pk-debut">PK de début</label>
            <input id="trafic-pk-debut" inputMode="decimal" placeholder={pk(route.pkDebut)} value={valeurs.pkDebut} onChange={(e) => changer({ pkDebut: e.target.value })} />
          </div>
          <div>
            <label htmlFor="trafic-pk-fin">PK de fin</label>
            <input id="trafic-pk-fin" inputMode="decimal" placeholder={pk(route.pkFin)} value={valeurs.pkFin} onChange={(e) => changer({ pkFin: e.target.value })} />
          </div>
        </div>
        {erreur && (
          <p className="alerte" role="alert">
            {erreur}
          </p>
        )}
        <div className="boutons-ligne">
          <button type="submit" className="principal" disabled={envoi}>
            {envoi ? 'Enregistrement…' : 'Ajouter le TMJA'}
          </button>
        </div>
      </form>
    </section>
  );
}
