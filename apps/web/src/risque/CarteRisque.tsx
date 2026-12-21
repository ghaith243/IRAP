/**
 * Carte du risque observé (F4.8, US-408) : chaque section colorée selon son niveau, avec un sélecteur
 * densité / risque rapporté au trafic et F&SI / FI. Un clic montre les accidents, le TMJA et les valeurs de la section.
 */
import { NIVEAUX_RISQUE, type SectionCarte, type SectionsRoute } from '@irap/shared';
import { useState } from 'react';
import { nombre, pk } from '../format';
import { Carte, type LigneCarte } from '../routes/Carte';

type Mesure = 'densite' | 'risqueTrafic';
type Gravite = 'fsi' | 'fi';

const MESURES: Record<Mesure, { libelle: string; unite: string }> = {
  densite: { libelle: 'Densité d’accidents', unite: 'accidents par km et par an' },
  risqueTrafic: { libelle: 'Risque rapporté au trafic', unite: 'accidents par million de km parcourus' },
};
const GRAVITES: Record<Gravite, string> = { fsi: 'F&SI (mortels ou graves)', fi: 'FI (mortels)' };
const SANS_VALEUR = '#8a94a3';

const valeurDe = (s: SectionCarte, mesure: Mesure, gravite: Gravite) => (gravite === 'fsi' ? s[mesure] : s.fi[mesure]);
const niveauDe = (s: SectionCarte, mesure: Mesure, gravite: Gravite) => (gravite === 'fsi' ? s.niveaux : s.niveauxFi)[mesure];

export function CarteRisque({ donnees }: { donnees: SectionsRoute }) {
  const [mesure, setMesure] = useState<Mesure>('densite');
  const [gravite, setGravite] = useState<Gravite>('fsi');
  const [choisie, setChoisie] = useState<number | null>(null);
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
    <div data-testid="carte-risque">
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

      <Carte lignes={lignes} hauteur={380} />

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
