/** Accidents (US-401, US-402) : import d'un fichier CSV, saisie à la main et liste. */
import { LIBELLES_GRAVITE, LIBELLES_USAGER, type ListeAccidents, type RouteResume, type SourceAccident } from '@irap/shared';
import { useCallback, useEffect, useState } from 'react';
import { FormulaireAccident } from '../../accidents/FormulaireAccident';
import { ImportAccidents } from '../../accidents/ImportAccidents';
import { appelApi } from '../../api';
import { dateFr } from '../../campagnes/libelles';
import { messageErreur } from '../../erreurs';
import { pk } from '../../format';

const LIBELLE_SOURCE: Record<SourceAccident, string> = { saisie: 'Saisie', import: 'Import', fictif: 'Fictif' };

export function Accidents() {
  const [routes, setRoutes] = useState<RouteResume[]>([]);
  const [liste, setListe] = useState<ListeAccidents | null>(null);
  const [filtreRoute, setFiltreRoute] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [saisie, setSaisie] = useState(false);
  /** Augmente après chaque ajout, import ou suppression : la liste est relue. */
  const [version, setVersion] = useState(0);
  const relire = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let actif = true;
    appelApi<RouteResume[]>('/routes')
      .then((r) => actif && setRoutes(r))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, []);

  useEffect(() => {
    let actif = true;
    appelApi<ListeAccidents>(`/accidents${filtreRoute ? `?route=${filtreRoute}` : ''}`)
      .then((l) => {
        if (!actif) return;
        setListe(l);
        setErreur(null);
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [filtreRoute, version]);

  async function supprimer(id: string, resume: string) {
    if (!window.confirm(`Supprimer cet accident ?\n${resume}`)) return;
    try {
      await appelApi(`/accidents/${id}`, { methode: 'DELETE' });
      relire();
    } catch (e) {
      setErreur(messageErreur(e));
    }
  }

  return (
    <section>
      <h1>Accidents</h1>
      <div className="boutons-ligne">
        <button type="button" aria-pressed={!saisie} onClick={() => setSaisie(false)}>
          Importer un fichier
        </button>
        <button type="button" aria-pressed={saisie} onClick={() => setSaisie(true)}>
          Saisir à la main
        </button>
      </div>
      {saisie ? <FormulaireAccident routes={routes} surAjout={relire} /> : <ImportAccidents surImport={relire} />}

      <h2>Accidents enregistrés{liste && ` (${liste.total})`}</h2>
      <div className="filtres">
        <label>
          Route{' '}
          <select value={filtreRoute} onChange={(e) => setFiltreRoute(e.target.value)}>
            <option value="">Toutes</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nom}
              </option>
            ))}
          </select>
        </label>
      </div>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!liste && !erreur && <p className="discret">Chargement…</p>}
      {liste?.total === 0 && <p className="discret">Aucun accident enregistré{filtreRoute && ' sur cette route'}.</p>}
      {liste && liste.accidents.length > 0 && (
        <>
          {liste.total > liste.accidents.length && <p className="discret">Les {liste.accidents.length} plus récents sont affichés.</p>}
          <div className="defile">
            <table className="comptes tableau-cartes">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Route</th>
                  <th>PK</th>
                  <th>Gravité</th>
                  <th>Usager</th>
                  <th>Source</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {liste.accidents.map((a) => (
                  <tr key={a.id}>
                    <td data-libelle="Date">{dateFr(a.date)}</td>
                    <td data-libelle="Route">{a.route.nom}</td>
                    <td data-libelle="PK">{pk(a.pk)}</td>
                    <td data-libelle="Gravité">{LIBELLES_GRAVITE[a.gravite]}</td>
                    <td data-libelle="Usager">{LIBELLES_USAGER[a.usager]}</td>
                    <td data-libelle="Source">
                      {a.source === 'fictif' ? <span className="badge badge-demo">Fictif</span> : LIBELLE_SOURCE[a.source]}
                    </td>
                    <td>
                      <button type="button" onClick={() => void supprimer(a.id, `${dateFr(a.date)}, ${a.route.nom}, PK ${pk(a.pk)}`)}>
                        Supprimer
                      </button>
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
