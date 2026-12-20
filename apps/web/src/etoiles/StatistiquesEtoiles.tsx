/** Part du linéaire à chaque niveau d'étoiles, par catégorie, comparée à la cible de 2030 (F3.4, US-304). */
import { CATEGORIES_USAGERS, LIBELLES_CATEGORIE, type StatistiquesCampagne, type StatistiquesCategorie } from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { nombre } from '../format';
import { NIVEAUX, type Niveau } from './carte';

const pourcent = (x: number) => `${nombre(x * 100, 0)} %`;

/** Les tranches de la barre, de 5 étoiles à « incomplet », dans l'ordre de la légende. */
function tranches(s: StatistiquesCategorie): { niveau: Niveau; km: number }[] {
  const km = (n: Niveau) => (n === 'na' ? s.kmNonApplicable : n === 'incomplet' ? s.kmIncomplet : (s.kmParEtoiles[n - 1] ?? 0));
  return NIVEAUX.map((n) => ({ niveau: n.niveau, km: km(n.niveau) }));
}

export function StatistiquesEtoiles({ campagne }: { campagne: string }) {
  const [stats, setStats] = useState<StatistiquesCampagne | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<StatistiquesCampagne>(`/campaigns/${campagne}/stats`)
      .then((s) => actif && setStats(s))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [campagne]);

  if (erreur) {
    return (
      <p className="alerte" role="alert">
        {erreur}
      </p>
    );
  }
  if (!stats) return null;

  return (
    <section data-testid="statistiques">
      <h2>Statistiques</h2>
      <p className="discret">
        Part de la longueur de la route à chaque niveau. Objectif 2030 : au moins {pourcent(stats.cible)} du linéaire noté à 3 étoiles ou plus (hors « non
        applicable » et « incomplet »).
      </p>
      <table className="statistiques">
        <tbody>
          {CATEGORIES_USAGERS.map((c) => {
            const s = stats.categories[c];
            const atteint = s.part3Plus !== null && s.part3Plus >= stats.cible;
            return (
              <tr key={c}>
                <th scope="row">{LIBELLES_CATEGORIE[c]}</th>
                <td className="barre-cellule">
                  <div
                    className="barre-etoiles"
                    role="img"
                    aria-label={tranches(s)
                      .filter((t) => t.km > 0)
                      .map((t) => `${NIVEAUX.find((n) => n.niveau === t.niveau)!.libelle} : ${pourcent(t.km / s.kmTotal)}`)
                      .join(', ')}
                  >
                    {s.kmTotal > 0 &&
                      tranches(s)
                        .filter((t) => t.km > 0)
                        .map((t) => {
                          const n = NIVEAUX.find((x) => x.niveau === t.niveau)!;
                          return (
                            <span
                              key={String(t.niveau)}
                              className={t.niveau === 'incomplet' ? 'tranche-incomplete' : undefined}
                              style={{
                                width: `${(t.km / s.kmTotal) * 100}%`,
                                background: t.niveau === 'incomplet' ? undefined : n.couleur,
                              }}
                              title={`${n.libelle} : ${nombre(t.km, 1)} km (${pourcent(t.km / s.kmTotal)})`}
                            />
                          );
                        })}
                  </div>
                </td>
                <td className="part-3-plus">
                  {s.part3Plus === null ? (
                    <span className="discret">Rien de noté</span>
                  ) : (
                    <>
                      <strong>{pourcent(s.part3Plus)}</strong> à 3 étoiles ou plus{' '}
                      <span className={atteint ? 'objectif-atteint' : 'objectif-manque'}>{atteint ? '✓ objectif atteint' : '✗ sous l’objectif'}</span>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
