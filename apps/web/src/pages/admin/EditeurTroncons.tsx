/** Tronçons d'une route (US-104) : tableau modifiable, coupure en deux, contrôle en direct et carte par vitesse limite. */
import {
  VITESSE_LIMITE_MAX,
  VITESSE_LIMITE_MIN,
  arrondiPk,
  couperAuPk,
  libellePk,
  verifierTroncons,
  type RouteDetail,
  type Troncon,
} from '@irap/shared';
import { useMemo, useState } from 'react';
import { appelApi } from '../../api';
import { messageErreur, nombreOuNull } from '../../erreurs';
import { Carte, type LigneCarte } from '../../routes/Carte';
import { PALIERS_VITESSE, couleurVitesse } from '../../routes/couleurs';

/** Une ligne du tableau : les champs numériques restent du texte tant que l'administrateur tape. */
interface Ligne {
  cle: number;
  pkDebut: string;
  pkFin: string;
  vitesse: string;
  pietons: boolean;
  cyclistes: boolean;
}

let compteur = 0;
const versLigne = (t: Troncon): Ligne => ({
  cle: ++compteur,
  pkDebut: String(t.pkDebut),
  pkFin: String(t.pkFin),
  vitesse: String(t.vitesseLimite),
  pietons: t.pietonsAttendus,
  cyclistes: t.cyclistesAttendus,
});

/** Les lignes saisies, en nombres ; un champ illisible devient NaN (verifierTroncons le signale). */
function versTroncons(lignes: readonly Ligne[]): Troncon[] {
  return lignes.map((l) => ({
    pkDebut: nombreOuNull(l.pkDebut) ?? Number.NaN,
    pkFin: nombreOuNull(l.pkFin) ?? Number.NaN,
    vitesseLimite: nombreOuNull(l.vitesse) ?? Number.NaN,
    pietonsAttendus: l.pietons,
    cyclistesAttendus: l.cyclistes,
  }));
}

function trier(lignes: readonly Ligne[]): Ligne[] {
  const cle = (l: Ligne) => nombreOuNull(l.pkDebut) ?? Number.POSITIVE_INFINITY;
  return [...lignes].sort((a, b) => cle(a) - cle(b));
}

export function EditeurTroncons({ route, surEnregistre }: { route: RouteDetail; surEnregistre: (r: RouteDetail) => void }) {
  const [lignes, setLignes] = useState<Ligne[]>(() => route.troncons.map(versLigne));
  const [pkCoupe, setPkCoupe] = useState('');
  const [erreurCoupe, setErreurCoupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [avertissement, setAvertissement] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const troncons = useMemo(() => versTroncons(lignes), [lignes]);
  const problemes = useMemo(() => verifierTroncons(route.pkDebut, route.pkFin, troncons), [route.pkDebut, route.pkFin, troncons]);
  const modifie = useMemo(() => {
    const cle = (t: Troncon) => JSON.stringify([arrondiPk(t.pkDebut), arrondiPk(t.pkFin), t.vitesseLimite, t.pietonsAttendus, t.cyclistesAttendus]);
    const apres = [...troncons].sort((a, b) => a.pkDebut - b.pkDebut || a.pkFin - b.pkFin).map(cle);
    return JSON.stringify(route.troncons.map(cle)) !== JSON.stringify(apres);
  }, [route.troncons, troncons]);

  const modifier = (cle: number, changement: Partial<Ligne>) => {
    setEnregistre(false);
    setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...changement } : l)));
  };

  function couper() {
    setErreurCoupe(null);
    const pk = nombreOuNull(pkCoupe);
    if (pk === null) {
      setErreurCoupe('Indiquez le PK où couper.');
      return;
    }
    const r = couperAuPk(troncons, pk);
    if ('erreur' in r) {
      setErreurCoupe(r.erreur);
      return;
    }
    setEnregistre(false);
    setLignes(r.troncons.map(versLigne));
    setPkCoupe('');
  }

  function couvrirToutelaRoute() {
    setEnregistre(false);
    setLignes([versLigne({ pkDebut: route.pkDebut, pkFin: route.pkFin, vitesseLimite: 90, pietonsAttendus: false, cyclistesAttendus: false })]);
  }

  async function enregistrer() {
    setErreur(null);
    setAvertissement(null);
    setEnvoi(true);
    try {
      const r = await appelApi<RouteDetail>(`/routes/${route.id}/troncons`, { methode: 'PUT', corps: { troncons } });
      setLignes(r.troncons.map(versLigne));
      setAvertissement(r.avertissement ?? null);
      setEnregistre(true);
      surEnregistre(r);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  }

  const lignesCarte: LigneCarte[] = route.troncons.some((t) => t.geometrie)
    ? route.troncons.flatMap((t) =>
        t.geometrie
          ? [
              {
                cle: `${t.pkDebut}-${t.pkFin}`,
                coordinates: t.geometrie.coordinates,
                couleur: couleurVitesse(t.vitesseLimite),
                epaisseur: 6,
                infobulle: `PK ${libellePk(t.pkDebut)} à ${libellePk(t.pkFin)} · ${t.vitesseLimite} km/h${t.pietonsAttendus ? ' · piétons' : ''}${t.cyclistesAttendus ? ' · cyclistes' : ''}`,
              },
            ]
          : [],
      )
    : [{ cle: 'trace', coordinates: route.trace.coordinates, couleur: '#7a8594', epaisseur: 4, pointille: true, infobulle: 'Aucun tronçon enregistré' }];

  return (
    <div className="editeur-troncons">
      <h2>Tronçons</h2>
      {route.problemesTroncons.length > 0 && (
        <p className="alerte" role="alert" data-testid="alerte-troncons">
          Tronçons incomplets : {route.problemesTroncons.join(' ; ')}.
        </p>
      )}

      <Carte lignes={lignesCarte} />
      <ul className="legende" aria-label="Légende des vitesses limites">
        {PALIERS_VITESSE.map((p) => (
          <li key={p.libelle}>
            <span className="pastille-couleur" style={{ background: p.couleur }} />
            {p.libelle}
          </li>
        ))}
      </ul>

      {lignes.length === 0 ? (
        <p>
          <button type="button" className="principal" onClick={couvrirToutelaRoute}>
            Couvrir toute la route (un tronçon à 90 km/h)
          </button>
        </p>
      ) : (
        <>
          <div className="coupe">
            <label htmlFor="pk-coupe">Couper au PK</label>
            <input
              id="pk-coupe"
              inputMode="decimal"
              value={pkCoupe}
              onChange={(e) => setPkCoupe(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  couper();
                }
              }}
              placeholder={libellePk((route.pkDebut + route.pkFin) / 2)}
            />
            <button type="button" onClick={couper}>
              Couper au PK…
            </button>
          </div>
          {erreurCoupe && (
            <p className="alerte" role="alert">
              {erreurCoupe}
            </p>
          )}

          <div className="defile">
            <table className="comptes tableau-cartes tableau-troncons">
              <thead>
                <tr>
                  <th>PK début</th>
                  <th>PK fin</th>
                  <th>Vitesse limite (km/h)</th>
                  <th>Piétons attendus</th>
                  <th>Cyclistes attendus</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lignes.map((l, i) => (
                  <tr key={l.cle}>
                    <td data-libelle="PK début">
                      <input aria-label={`PK de début du tronçon ${i + 1}`} inputMode="decimal" value={l.pkDebut} onChange={(e) => modifier(l.cle, { pkDebut: e.target.value })} onBlur={() => setLignes((ls) => trier(ls))} />
                    </td>
                    <td data-libelle="PK fin">
                      <input aria-label={`PK de fin du tronçon ${i + 1}`} inputMode="decimal" value={l.pkFin} onChange={(e) => modifier(l.cle, { pkFin: e.target.value })} onBlur={() => setLignes((ls) => trier(ls))} />
                    </td>
                    <td data-libelle="Vitesse limite (km/h)">
                      <input
                        aria-label={`Vitesse limite du tronçon ${i + 1}`}
                        inputMode="numeric"
                        value={l.vitesse}
                        onChange={(e) => modifier(l.cle, { vitesse: e.target.value })}
                        title={`De ${VITESSE_LIMITE_MIN} à ${VITESSE_LIMITE_MAX} km/h`}
                      />
                    </td>
                    <td data-libelle="Piétons attendus">
                      <input type="checkbox" aria-label={`Piétons attendus sur le tronçon ${i + 1}`} checked={l.pietons} onChange={(e) => modifier(l.cle, { pietons: e.target.checked })} />
                    </td>
                    <td data-libelle="Cyclistes attendus">
                      <input type="checkbox" aria-label={`Cyclistes attendus sur le tronçon ${i + 1}`} checked={l.cyclistes} onChange={(e) => modifier(l.cle, { cyclistes: e.target.checked })} />
                    </td>
                    <td className="actions">
                      <button type="button" onClick={() => { setEnregistre(false); setLignes((ls) => ls.filter((x) => x.cle !== l.cle)); }}>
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

      {problemes.length > 0 && lignes.length > 0 && (
        <ul className="problemes" role="alert" data-testid="problemes-troncons">
          {problemes.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {problemes.length === 0 && lignes.length > 0 && <p className="ecart-ok">Les tronçons couvrent toute la route, sans trou ni chevauchement.</p>}

      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {enregistre && (
        <p role="status" data-testid="troncons-enregistres">
          Tronçons enregistrés.
        </p>
      )}
      {avertissement && (
        <p className="alerte" role="status" data-testid="avertissement-troncons">
          {avertissement}
        </p>
      )}
      {lignes.length > 0 && (
        <div className="boutons-ligne">
          <button type="button" className="principal" onClick={enregistrer} disabled={problemes.length > 0 || envoi || !modifie}>
            {envoi ? 'Enregistrement…' : 'Enregistrer les tronçons'}
          </button>
        </div>
      )}
    </div>
  );
}
