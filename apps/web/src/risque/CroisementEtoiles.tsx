/**
 * Croisement accidents × étoiles (F4.10, US-410) : matrice de 4 cases, puis liste et carte des sections à « risque caché »,
 * peu d'accidents connus mais une route à 1 ou 2 étoiles pour les occupants.
 */
import { CASES_CROISEMENT, NIVEAU_BEAUCOUP_ACCIDENTS, NIVEAUX_RISQUE, caseCroisement, type CaseCroisement, type SectionsRoute } from '@irap/shared';
import { Link } from 'react-router-dom';
import { pk } from '../format';
import { Carte, type LigneCarte } from '../routes/Carte';
import { GRAVITES, MESURES, type ChoixRisque } from './CarteRisque';

const COULEURS: Record<CaseCroisement, string> = {
  danger_confirme: '#c0392b',
  risque_cache: '#7b2cbf',
  comportement: '#e67e22',
  peu_risquee: '#1e7a3c',
};
const ORDRE: CaseCroisement[][] = [
  ['danger_confirme', 'comportement'],
  ['risque_cache', 'peu_risquee'],
];

export function CroisementEtoiles({ donnees, choix, changer }: { donnees: SectionsRoute; choix: ChoixRisque; changer: (c: Partial<ChoixRisque>) => void }) {
  const { mesure, gravite } = choix;
  const cases = donnees.sections.map((s) => ({ section: s, cas: caseCroisement((gravite === 'fsi' ? s.niveaux : s.niveauxFi)[mesure], s.etoiles) }));
  const compter = (c: CaseCroisement) => cases.filter((x) => x.cas === c).length;
  const nonClassees = cases.filter((x) => x.cas === null);
  const sansEtoiles = donnees.sections.filter((s) => s.etoiles.classe === null).length;
  const caches = cases.filter((x) => x.cas === 'risque_cache').map((x) => x.section);
  const seuil = NIVEAUX_RISQUE[NIVEAU_BEAUCOUP_ACCIDENTS - 1]!.nom;

  function montrer(numero: number) {
    changer({ choisie: numero });
    document.getElementById('carte-risque')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const lignes: LigneCarte[] = cases.flatMap(({ section: s, cas }) =>
    s.geometrie
      ? [
          {
            cle: `croisement-${s.numero}`,
            coordinates: s.geometrie.coordinates,
            couleur: cas ? COULEURS[cas] : '#8a94a3',
            pointille: cas === null,
            epaisseur: cas === 'risque_cache' ? 8 : 5,
            infobulle: `Section ${s.numero} · PK ${pk(s.pkDebut)} à ${pk(s.pkFin)} · ${cas ? CASES_CROISEMENT[cas].titre : 'non classée'}`,
            surClic: () => montrer(s.numero),
          },
        ]
      : [],
  );

  return (
    <section data-testid="croisement">
      <h3>Accidents × étoiles : le risque caché</h3>
      {donnees.campagneEtoiles ? (
        <p className="discret">
          Étoiles des occupants de la campagne du {new Date(donnees.campagneEtoiles.date).toLocaleDateString('fr-FR')} ({donnees.campagneEtoiles.sens}) :{' '}
          <Link to={`/etoiles/${donnees.campagneEtoiles.id}`}>voir sa carte des étoiles</Link>. Une section est « 1 ou 2 étoiles » si plus de la moitié de sa longueur
          l'est. « Beaucoup d'accidents » : niveau {seuil} ou plus, pour la mesure de la carte ({MESURES[mesure].libelle.toLowerCase()} des {GRAVITES[gravite]}).
        </p>
      ) : (
        <p className="avertissement" role="status">
          Aucune campagne de cette route n'a encore d'étoiles calculées : validez des segments pour pouvoir croiser accidents et étoiles.
        </p>
      )}

      {donnees.campagneEtoiles && (
        <>
          <table className="matrice-croisement">
            <thead>
              <tr>
                <th aria-hidden="true" />
                <th scope="col">1 ou 2 étoiles</th>
                <th scope="col">3 étoiles ou plus</th>
              </tr>
            </thead>
            <tbody>
              {ORDRE.map((ligne, i) => (
                <tr key={i}>
                  <th scope="row">{i === 0 ? 'Beaucoup d’accidents' : 'Peu d’accidents'}</th>
                  {ligne.map((c) => (
                    <td key={c} style={{ borderLeftColor: COULEURS[c] }}>
                      <strong className="nombre-case">{compter(c)}</strong> {CASES_CROISEMENT[c].titre.toLowerCase()}
                      <span className="discret">{CASES_CROISEMENT[c].lecture}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {nonClassees.length > 0 && (
            <p className="discret">
              {nonClassees.length} section{nonClassees.length > 1 ? 's' : ''} non classée{nonClassees.length > 1 ? 's' : ''}
              {sansEtoiles > 0 && ` : ${sansEtoiles} pas encore assez validée${sansEtoiles > 1 ? 's' : ''} (étoiles sur moins de la moitié de la longueur)`}
              {mesure === 'risqueTrafic' && ' ; sans TMJA, une section n’a pas de niveau de risque rapporté au trafic'}.
            </p>
          )}

          <h4>Sections à risque caché ({caches.length})</h4>
          {caches.length === 0 ? (
            <p className="discret">Aucune pour l'instant.</p>
          ) : (
            <ul className="liste-caches">
              {caches.map((s) => (
                <li key={s.numero}>
                  <button type="button" className="lien" onClick={() => montrer(s.numero)}>
                    PK {pk(s.pkDebut)} à {pk(s.pkFin)}
                  </button>{' '}
                  <span className="discret">
                    · {s.accidents[gravite]} {gravite === 'fsi' ? 'F&SI' : 'FI'} · {Math.round((s.etoiles.kmFaibles / s.longueurKm) * 100)} % à 1 ou 2 étoiles
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Carte lignes={lignes} hauteur={320} />
          <p className="legende-niveaux">
            {(Object.keys(COULEURS) as CaseCroisement[]).map((c) => (
              <span key={c} className="niveau-risque">
                <span className="pastille-niveau" style={{ background: COULEURS[c] }} aria-hidden="true" />
                {CASES_CROISEMENT[c].titre.toLowerCase()}
              </span>
            ))}
            <span className="niveau-risque">
              <span className="trait-pointille" aria-hidden="true" />
              non classée
            </span>
          </p>
        </>
      )}
    </section>
  );
}
