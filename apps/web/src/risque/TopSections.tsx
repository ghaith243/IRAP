/** Les 10 sections les plus risquées selon la mesure de la carte (F4.9, US-409) ; un clic ouvre la section sur la carte. */
import { NIVEAUX_RISQUE, plusRisquees, valeurMesure, type SectionsRoute } from '@irap/shared';
import { nombre, pk } from '../format';
import { GRAVITES, MESURES, type ChoixRisque } from './CarteRisque';

export function TopSections({ donnees, choix, changer }: { donnees: SectionsRoute; choix: ChoixRisque; changer: (c: Partial<ChoixRisque>) => void }) {
  const { mesure, gravite } = choix;
  const top = plusRisquees(donnees.sections, mesure, gravite);
  const niveauxDe = (s: (typeof top)[number]) => (gravite === 'fsi' ? s.niveaux : s.niveauxFi)[mesure];

  function montrer(numero: number) {
    changer({ choisie: numero });
    document.getElementById('carte-risque')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <section data-testid="top-sections">
      <h3>Les {top.length === 10 ? 10 : top.length} sections les plus risquées</h3>
      <p className="discret">
        Classées selon la mesure choisie sur la carte : {MESURES[mesure].libelle.toLowerCase()} des {GRAVITES[gravite]}. Cliquez sur une section pour la voir sur la
        carte.
      </p>
      {top.length === 0 ? (
        <p className="discret">Aucune section n'a d'accident de cette gravité{mesure === 'risqueTrafic' ? ' avec un TMJA' : ''} sur la période.</p>
      ) : (
        <div className="defile">
          <table className="comptes tableau-cartes">
            <thead>
              <tr>
                <th>Rang</th>
                <th>Section</th>
                <th>{MESURES[mesure].libelle}</th>
                <th>Niveau</th>
                <th>F&amp;SI</th>
                <th>FI</th>
              </tr>
            </thead>
            <tbody>
              {top.map((s, i) => {
                const niveau = niveauxDe(s);
                const n = niveau === null ? null : NIVEAUX_RISQUE[niveau - 1]!;
                return (
                  <tr key={s.numero} className={choix.choisie === s.numero ? 'ligne-choisie' : undefined}>
                    <td data-libelle="Rang">{i + 1}</td>
                    <td data-libelle="Section">
                      <button type="button" className="lien" onClick={() => montrer(s.numero)}>
                        PK {pk(s.pkDebut)} à {pk(s.pkFin)}
                      </button>
                    </td>
                    <td data-libelle={MESURES[mesure].libelle}>{nombre(valeurMesure(s, mesure, gravite), 2)}</td>
                    <td data-libelle="Niveau">
                      {n && (
                        <span className="niveau-risque">
                          <span className="pastille-niveau" style={{ background: n.couleur }} aria-hidden="true" />
                          {n.nom}
                        </span>
                      )}
                    </td>
                    <td data-libelle="F&SI">{s.accidents.fsi}</td>
                    <td data-libelle="FI">{s.accidents.fi}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
