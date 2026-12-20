/** Étoiles d'un segment pour les quatre catégories d'usagers, avec le détail du calcul (US-301, US-302). */
import { CATEGORIES_USAGERS, LIBELLES_CATEGORIE, LIBELLES_COLLISION, type CalculSegment } from '@irap/shared';
import { nombre } from '../format';
import { ecrireTerme } from './ecrire';

export function Etoiles({ nombre: n }: { nombre: number }) {
  return (
    <span className={`etoiles etoiles-${n}`} role="img" aria-label={`${n} étoile${n > 1 ? 's' : ''} sur 5`}>
      {'★'.repeat(n)}
      {'☆'.repeat(5 - n)}
    </span>
  );
}

export function TableauEtoiles({ calcul }: { calcul: CalculSegment }) {
  return (
    <>
      <h3>Étoiles du segment</h3>
      <table className="tableau-etoiles">
        <thead>
          <tr>
            <th>Usagers</th>
            <th>Étoiles</th>
            <th>SRS</th>
          </tr>
        </thead>
        <tbody>
          {CATEGORIES_USAGERS.map((c) => {
            const r = calcul.resultats[c];
            return (
              <tr key={c}>
                <th scope="row">{LIBELLES_CATEGORIE[c]}</th>
                {r.statut === 'calcule' ? (
                  <>
                    <td>
                      <Etoiles nombre={r.etoiles} />
                    </td>
                    <td>{nombre(r.srs, 2)}</td>
                  </>
                ) : (
                  <td colSpan={2}>
                    <span className="etoiles etoiles-na">Non applicable</span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <details>
        <summary>Détail du calcul</summary>
        <p className="discret">
          Vitesse utilisée : {nombre(calcul.vitesseKmh)} km/h (limite : {nombre(calcul.vitesseLimite)} km/h). Score = probabilité × gravité × facteur de
          vitesse.
        </p>
        {CATEGORIES_USAGERS.map((c) => {
          const r = calcul.resultats[c];
          return (
            r.statut === 'calcule' && (
              <div key={c}>
                <strong>{LIBELLES_CATEGORIE[c]}</strong>
                <ul>
                  {r.termes.map((t) => (
                    <li key={t.type}>
                      {LIBELLES_COLLISION[t.type]} : {ecrireTerme(t)}
                    </li>
                  ))}
                </ul>
              </div>
            )
          );
        })}
      </details>
    </>
  );
}
