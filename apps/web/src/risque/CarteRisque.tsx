/**
 * Carte du risque observé (F4.8, US-408) : chaque section colorée selon son niveau, avec un sélecteur
 * densité / risque rapporté au trafic et F&SI / FI. Un clic montre les accidents, le TMJA et les valeurs de la section.
 */
import { NIVEAUX_RISQUE, valeurMesure, type GraviteRisque, type MesureRisque, type SectionCarte, type SectionsRoute } from '@irap/shared';
import { nombre, pk } from '../format';
import { Carte, type LigneCarte } from '../routes/Carte';

type Mesure = MesureRisque;
type Gravite = GraviteRisque;

export const MESURES: Record<Mesure, { libelle: string; unite: string }> = {
  densite: { libelle: 'Densité d’accidents', unite: 'accidents par km et par an' },
  risqueTrafic: { libelle: 'Risque rapporté au trafic', unite: 'accidents par million de km parcourus' },
};
export const GRAVITES: Record<Gravite, string> = { fsi: 'F&SI (mortels ou graves)', fi: 'FI (mortels)' };
const SANS_VALEUR = '#8a94a3';

const valeurDe = valeurMesure;
const niveauDe = (s: SectionCarte, mesure: Mesure, gravite: Gravite) => (gravite === 'fsi' ? s.niveaux : s.niveauxFi)[mesure];

export interface ChoixRisque {
  mesure: Mesure;
  gravite: Gravite;
  /** Numéro de la section ouverte, null si aucune. */
  choisie: number | null;
}

/** Le choix est tenu par la page : le classement (US-409) suit la même mesure et ouvre une section sur la carte. */
export function CarteRisque({ donnees, choix, changer }: { donnees: SectionsRoute; choix: ChoixRisque; changer: (c: Partial<ChoixRisque>) => void }) {
  const { mesure, gravite, choisie } = choix;
  const setMesure = (m: Mesure) => changer({ mesure: m });
  const setGravite = (g: Gravite) => changer({ gravite: g });
  const setChoisie = (n: number | null) => changer({ choisie: n });
  const section = donnees.sections.find((s) => s.numero === choisie) ?? null;

  const lignes: LigneCarte[] = donnees.sections.flatMap((s) => {
    if (!s.geometrie) return [];
    const niveau = niveauDe(s, mesure, gravite);
    const n = niveau === null ? null : NIVEAUX_RISQUE[niveau - 1]!;
    const valeur = valeurDe(s, mesure, gravite);
    return [
      {
        cle: `${s.numero}-${mesure}-${gravite}`,
        coordinates: s.geometrie.coordinates,
        couleur: n?.couleur ?? SANS_VALEUR,
        // Sans TMJA, pas de risque rapporté au trafic : la section reste visible, en pointillés gris.
        pointille: n === null,
        epaisseur: s.numero === choisie ? 9 : 6,
        infobulle: `Section ${s.numero} · PK ${pk(s.pkDebut)} à ${pk(s.pkFin)} · ${n ? `${nombre(valeur, 2)} (${n.nom})` : 'sans TMJA'}`,
        surClic: () => setChoisie(s.numero),
      },
    ];
  });

  return (
    <div data-testid="carte-risque" id="carte-risque">
      <h3>Carte du risque</h3>
      <div className="filtres" role="group" aria-label="Mesure affichée">
        {(Object.keys(MESURES) as Mesure[]).map((m) => (
          <label key={m}>
            <input type="radio" name="mesure-risque" checked={mesure === m} onChange={() => setMesure(m)} /> {MESURES[m].libelle}
          </label>
        ))}
        <span className="separateur" aria-hidden="true">
          |
        </span>
        {(Object.keys(GRAVITES) as Gravite[]).map((g) => (
          <label key={g}>
            <input type="radio" name="gravite-risque" checked={gravite === g} onChange={() => setGravite(g)} /> {GRAVITES[g]}
          </label>
        ))}
      </div>

      {/* Une section choisie (clic ou classement) : la carte se cadre dessus. */}
      <Carte lignes={lignes} aCadrer={section ? lignes.filter((l) => l.cle.startsWith(`${section.numero}-`)) : lignes} hauteur={380} />

      <p className="legende-niveaux">
        {NIVEAUX_RISQUE.map((n) => (
          <span key={n.niveau} className="niveau-risque">
            <span className="pastille-niveau" style={{ background: n.couleur }} aria-hidden="true" />
            {n.nom}
          </span>
        ))}
        {mesure === 'risqueTrafic' && (
          <span className="niveau-risque">
            <span className="trait-pointille" aria-hidden="true" />
            sans TMJA
          </span>
        )}
      </p>
      <p className="discret">
        {MESURES[mesure].libelle} des {GRAVITES[gravite]}, en {MESURES[mesure].unite}.{' '}
        {gravite === 'fi' && 'Les niveaux des FI utilisent les mêmes bornes que les F&SI. '}
        Cliquez sur une section pour voir ses accidents, son TMJA et ses valeurs.
      </p>

      {section && (
        <div className="panneau-section" role="region" aria-label={`Section ${section.numero}`}>
          <h4>
            Section {section.numero} · PK {pk(section.pkDebut)} à {pk(section.pkFin)} ({nombre(section.longueurKm, 3).replace(/,?0+$/, '')} km)
          </h4>
          <table className="etat">
            <tbody>
              <tr>
                <th scope="row">Accidents</th>
                <td>
                  {section.accidents.total} : {section.accidents.deces} décès, {section.accidents.blessure_grave} blessé
                  {section.accidents.blessure_grave > 1 ? 's' : ''} grave{section.accidents.blessure_grave > 1 ? 's' : ''}, {section.accidents.blessure_legere}{' '}
                  blessé{section.accidents.blessure_legere > 1 ? 's' : ''} léger{section.accidents.blessure_legere > 1 ? 's' : ''} (F&amp;SI {section.accidents.fsi}, FI{' '}
                  {section.accidents.fi})
                </td>
              </tr>
              <tr>
                <th scope="row">TMJA</th>
                <td>
                  {section.tmja
                    ? `${section.tmja.valeur.toLocaleString('fr-FR')} véhicules/jour (${section.tmja.annee}${section.tmja.portion ? ', mesure de la portion' : ', mesure de la route'})`
                    : 'aucun : densité seule'}
                </td>
              </tr>
              <tr>
                <th scope="row">Densité</th>
                <td>
                  F&amp;SI {nombre(section.densite, 2)} · FI {nombre(section.fi.densite, 2)} /km/an
                </td>
              </tr>
              <tr>
                <th scope="row">Risque rapporté au trafic</th>
                <td>
                  F&amp;SI {nombre(section.risqueTrafic, 2)} · FI {nombre(section.fi.risqueTrafic, 2)} /million de km
                </td>
              </tr>
            </tbody>
          </table>
          <button type="button" onClick={() => setChoisie(null)}>
            Fermer
          </button>
        </div>
      )}
    </div>
  );
}
