/** Statistiques des accidents de la période : par année, par gravité et par catégorie d'usager (F4.9, US-409). */
import { GRAVITES, LIBELLES_GRAVITE, LIBELLES_USAGER, USAGERS, type StatistiquesAccidents as Stats } from '@irap/shared';

interface Barre {
  libelle: string;
  valeur: number;
  /** Partie mortelle ou grave de la barre (F&SI), dessinée plus foncée. */
  dont?: number;
}

/** Diagramme en barres horizontales, sans bibliothèque : chaque barre porte aussi son nombre en clair. */
function Barres({ titre, barres, legendeDont }: { titre: string; barres: Barre[]; legendeDont?: string }) {
  const max = Math.max(1, ...barres.map((b) => b.valeur));
  return (
    <figure className="graphique">
      <figcaption>{titre}</figcaption>
      <table className="barres">
        <tbody>
          {barres.map((b) => (
            <tr key={b.libelle}>
              <th scope="row">{b.libelle}</th>
              <td>
                <span className="barre" style={{ width: `${(b.valeur / max) * 75}%` }} role="img" aria-label={`${b.libelle} : ${b.valeur}${b.dont !== undefined ? `, dont ${b.dont} F&SI` : ''}`}>
                  {b.dont !== undefined && b.valeur > 0 && <span className="barre-dont" style={{ width: `${(b.dont / b.valeur) * 100}%` }} />}
                </span>
                <span className="barre-nombre">
                  {b.valeur}
                  {b.dont !== undefined && <span className="discret"> (dont {b.dont})</span>}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {legendeDont && <p className="discret legende-barres">Partie foncée : {legendeDont}.</p>}
    </figure>
  );
}

export function StatistiquesAccidents({ stats }: { stats: Stats }) {
  return (
    <section data-testid="statistiques-accidents">
      <h3>Accidents de la période</h3>
      <div className="graphiques">
        <Barres
          titre="Par année"
          barres={stats.parAnnee.map((a) => ({ libelle: String(a.annee), valeur: a.total, dont: a.fsi }))}
          legendeDont="accidents mortels ou graves (F&SI)"
        />
        <Barres titre="Par gravité" barres={GRAVITES.map((g) => ({ libelle: LIBELLES_GRAVITE[g], valeur: stats.parGravite[g] }))} />
        <Barres
          titre="Par catégorie d'usager"
          barres={USAGERS.map((u) => ({ libelle: LIBELLES_USAGER[u], valeur: stats.parUsager[u], dont: stats.parUsager.fsi[u] }))}
          legendeDont="accidents mortels ou graves (F&SI)"
        />
      </div>
    </section>
  );
}
