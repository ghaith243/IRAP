/**
 * Sections d'analyse du risque d'une route et leurs accidents, rattachés par leur PK (F4.4, US-404),
 * sur une période choisie, avec les F&SI et les FI (F4.5, US-405), la densité et le risque rapporté au trafic (F4.6, US-406),
 * leur niveau de risque en 5 couleurs (F4.7, US-407), la carte (US-408), le classement et les statistiques (US-409),
 * et le croisement avec les étoiles (US-410).
 */
import { NIVEAUX_RISQUE, type NiveauRisque, type SectionsRoute as Sections } from '@irap/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../api';
import { useAuth } from '../auth/contexte';
import { messageErreur } from '../erreurs';
import { nombre, pk } from '../format';
import { CarteRisque, type ChoixRisque } from './CarteRisque';
import { CroisementEtoiles } from './CroisementEtoiles';
import { StatistiquesAccidents } from './StatistiquesAccidents';
import { TopSections } from './TopSections';

const km = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 3 });
const decimal = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 3 });

/** Pastille de couleur d'un niveau de risque, avec son nom en clair (la couleur seule ne suffit pas). */
function Niveau({ niveau }: { niveau: NiveauRisque | null }) {
  if (niveau === null) return null;
  const n = NIVEAUX_RISQUE[niveau - 1]!;
  return (
    <span className="niveau-risque" title={n.libelle}>
      <span className="pastille-niveau" style={{ background: n.couleur }} aria-hidden="true" />
      {n.nom}
    </span>
  );
}

/** « vert < 0,1 ≤ jaune < 0,25 ≤ … ≤ noir » */
const lireBornes = (bornes: readonly number[]) =>
  NIVEAUX_RISQUE.map((n, i) => (i < bornes.length ? `${n.nom} < ${decimal(bornes[i]!)}` : `≥ ${decimal(bornes[i - 1]!)} ${n.nom}`)).join(' · ');

export function SectionsRoute({ route }: { route: { id: string } }) {
  const { utilisateur } = useAuth();
  const [donnees, setDonnees] = useState<Sections | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  // Période appliquée (null : celle que propose l'API, de la première à la dernière année d'accident).
  const [periode, setPeriode] = useState<{ debut: string; fin: string } | null>(null);
  const [saisie, setSaisie] = useState({ debut: '', fin: '' });
  // Mesure de la carte et du classement, et section ouverte (US-408, US-409).
  const [choix, setChoix] = useState<ChoixRisque>({ mesure: 'densite', gravite: 'fsi', choisie: null });
  const changer = (c: Partial<ChoixRisque>) => setChoix((ancien) => ({ ...ancien, ...c }));

  useEffect(() => {
    let actif = true;
    const requete = periode ? `?debut=${encodeURIComponent(periode.debut)}&fin=${encodeURIComponent(periode.fin)}` : '';
    appelApi<Sections>(`/routes/${route.id}/sections${requete}`)
      .then((d) => {
        if (!actif) return;
        setErreur(null);
        setDonnees(d);
        if (d.periode) setSaisie({ debut: String(d.periode.debut), fin: String(d.periode.fin) });
      })
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [route.id, periode]);

  function appliquer(e: FormEvent) {
    e.preventDefault();
    setPeriode({ ...saisie });
  }

  if (!donnees) {
    return erreur ? (
      <p className="alerte" role="alert">
        {erreur}
      </p>
    ) : null;
  }
  const somme = (cle: 'total' | 'fsi' | 'fi') => donnees.sections.reduce((n, s) => n + s.accidents[cle], 0);
  const derniere = donnees.sections.at(-1);
  const courte = derniere && donnees.sections.length > 1 && derniere.longueurKm < donnees.longueurKm;
  const admin = utilisateur?.roles.includes('administrateur') ?? false;

  return (
    <section data-testid="sections">
      <h2>Sections d'analyse du risque</h2>
      <p className="discret">
        {donnees.sections.length} section{donnees.sections.length > 1 ? 's' : ''} de {km(donnees.longueurKm)} km à partir du PK {pk(donnees.route.pkDebut)}
        {courte && <> ; la dernière fait {km(derniere.longueurKm)} km et compte pour sa vraie longueur</>}. Chaque accident va dans la section qui contient son
        PK. F&amp;SI : accidents mortels ou graves (décès et blessures graves) ; FI : accidents mortels.
        {admin && (
          <>
            {' '}
            La longueur des sections se change dans <Link to="/admin/parametres">Paramètres</Link>.
          </>
        )}
      </p>

      {donnees.anneesAccidents ? (
        <form className="filtres" onSubmit={appliquer} noValidate aria-label="Période d'analyse">
          <label>
            De{' '}
            <input
              type="number"
              className="annee"
              aria-label="Année de début"
              min={1990}
              value={saisie.debut}
              onChange={(e) => setSaisie((s) => ({ ...s, debut: e.target.value }))}
            />
          </label>
          <label>
            à{' '}
            <input
              type="number"
              className="annee"
              aria-label="Année de fin"
              min={1990}
              value={saisie.fin}
              onChange={(e) => setSaisie((s) => ({ ...s, fin: e.target.value }))}
            />
          </label>
          <button type="submit">Afficher</button>
          <span className="discret">
            Accidents connus de {donnees.anneesAccidents.min} à {donnees.anneesAccidents.max}.
          </span>
        </form>
      ) : (
        <p className="discret">Aucun accident enregistré sur cette route.</p>
      )}

      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {(donnees.fictif.accidents > 0 || donnees.fictif.trafic) && (
        <p className="avertissement bandeau-fictif" role="status">
          <span className="badge badge-demo">Jeu fictif</span>{' '}
          {[
            donnees.fictif.accidents > 0 && (donnees.fictif.accidents > 1 ? `${donnees.fictif.accidents} accidents de la période sont fictifs` : '1 accident de la période est fictif'),
            donnees.fictif.trafic && 'des TMJA de cette route sont fictifs',
          ]
            .filter(Boolean)
            .join(' ; ')}
          {' '}: données inventées pour la démonstration, pas celles de l'ONSR.
        </p>
      )}
      {donnees.avertissement && (
        <p className="avertissement" role="status">
          ⚠ {donnees.avertissement}
        </p>
      )}
      {donnees.periode && (
        <p>
          Sur {donnees.periode.nbAnnees} an{donnees.periode.nbAnnees > 1 ? 's' : ''} ({donnees.periode.debut} à {donnees.periode.fin}) :{' '}
          <strong>{somme('total')}</strong> accident{somme('total') > 1 ? 's' : ''}, dont <strong>{somme('fsi')}</strong> F&amp;SI et{' '}
          <strong>{somme('fi')}</strong> FI.
        </p>
      )}
      {donnees.periode && (
        <p className="discret">
          Densité = F&amp;SI ÷ (longueur × années), en accidents par km et par an. Risque rapporté au trafic = F&amp;SI ÷ (TMJA × 365 × longueur × années) × 1 000 000, en
          accidents par million de km parcourus. Le TMJA retenu est le plus récent de la période, sinon le plus proche.
        </p>
      )}
      {donnees.periode && (
        <div className="legende-niveaux">
          <p>
            {NIVEAUX_RISQUE.map((n) => (
              <span key={n.niveau} className="niveau-risque">
                <span className="pastille-niveau" style={{ background: n.couleur }} aria-hidden="true" />
                {n.nom} : {n.libelle.toLowerCase()}
              </span>
            ))}
          </p>
          <p className="discret">
            Densité : {lireBornes(donnees.bornes.densite)}. Risque rapporté au trafic : {lireBornes(donnees.bornes.risqueTrafic)}.
            {admin ? (
              <>
                {' '}
                Bornes provisoires, modifiables dans <Link to="/admin/parametres">Paramètres</Link>.
              </>
            ) : (
              ' Bornes provisoires, en attendant la spécification iRAP.'
            )}
          </p>
        </div>
      )}
      {donnees.sansTmja > 0 && (
        <p className="avertissement" role="status">
          {donnees.sansTmja === donnees.sections.length ? 'Aucune section n’a de TMJA' : `${donnees.sansTmja} section${donnees.sansTmja > 1 ? 's' : ''} sans TMJA`} :
          densité seule, sans risque rapporté au trafic.
          {admin && ' Le TMJA se saisit sur la fiche de la route.'}
        </p>
      )}
      {donnees.horsRoute > 0 && (
        <p className="alerte" role="alert">
          {donnees.horsRoute} accident{donnees.horsRoute > 1 ? 's ont un PK' : ' a un PK'} hors de la route : il{donnees.horsRoute > 1 ? 's ne sont' : ' n’est'} dans aucune
          section.
        </p>
      )}
      {donnees.periode && (
        <>
          <CarteRisque donnees={donnees} choix={choix} changer={changer} />
          <TopSections donnees={donnees} choix={choix} changer={changer} />
          <CroisementEtoiles donnees={donnees} choix={choix} changer={changer} />
          <StatistiquesAccidents stats={donnees.statistiques} />
        </>
      )}

      <h3>Tableau des sections</h3>
      <div className="defile">
        <table className="comptes tableau-cartes">
          <thead>
            <tr>
              <th>Section</th>
              <th>PK</th>
              <th>Longueur (km)</th>
              <th>Accidents</th>
              <th>F&amp;SI</th>
              <th>FI</th>
              <th>Blessés légers</th>
              <th>Densité (/km/an)</th>
              <th>TMJA</th>
              <th>Risque rapporté au trafic (/million de km)</th>
            </tr>
          </thead>
          <tbody>
            {donnees.sections.map((s) => (
              <tr key={s.numero}>
                <td data-libelle="Section">{s.numero}</td>
                <td data-libelle="PK" className="sans-coupure">
                  {pk(s.pkDebut)} à {pk(s.pkFin)}
                </td>
                <td data-libelle="Longueur (km)">{km(s.longueurKm)}</td>
                <td data-libelle="Accidents">{s.accidents.total}</td>
                <td data-libelle="F&SI">
                  <strong>{s.accidents.fsi}</strong>
                </td>
                <td data-libelle="FI">{s.accidents.fi}</td>
                <td data-libelle="Blessés légers">{s.accidents.blessure_legere}</td>
                <td data-libelle="Densité (/km/an)" className="sans-coupure">
                  {nombre(s.densite, 2)} <Niveau niveau={s.niveaux.densite} />
                </td>
                <td data-libelle="TMJA">
                  {s.tmja ? (
                    <>
                      {s.tmja.valeur.toLocaleString('fr-FR')} <span className="discret">({s.tmja.annee}{s.tmja.portion ? ', portion' : ''})</span>
                    </>
                  ) : (
                    <span className="discret">sans TMJA</span>
                  )}
                </td>
                <td data-libelle="Risque / trafic" className="sans-coupure">
                  {nombre(s.risqueTrafic, 2)} <Niveau niveau={s.niveaux.risqueTrafic} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
