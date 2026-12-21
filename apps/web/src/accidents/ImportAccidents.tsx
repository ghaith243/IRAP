/** Import d'un fichier CSV : contrôle, rapport ligne par ligne, puis confirmation (US-402). */
import { MODELE_CSV_ACCIDENTS, type CorpsImport, type RapportImport } from '@irap/shared';
import { useState } from 'react';
import { ZoneDepot } from '../ZoneDepot';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { lireFichierCsv } from './fichier';

/** Au-delà, le rapport serait illisible à l'écran : on corrige déjà les premières. */
const ERREURS_AFFICHEES = 100;
const s = (n: number) => (n > 1 ? 's' : '');

// Le BOM (\uFEFF) dit à Excel que le fichier est en UTF-8.
const ADRESSE_MODELE = `data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${MODELE_CSV_ACCIDENTS}`)}`;

export function ImportAccidents({ surImport }: { surImport: () => void }) {
  const [fichier, setFichier] = useState<{ nom: string; csv: string } | null>(null);
  const [rapport, setRapport] = useState<RapportImport | null>(null);
  const [fictif, setFictif] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const envoyer = async (csv: string, controleSeul: boolean) => {
    setEnvoi(true);
    setErreur(null);
    try {
      const corps: CorpsImport = { csv, fictif };
      setRapport(await appelApi<RapportImport>(`/accidents/import${controleSeul ? '?dryRun=true' : ''}`, { methode: 'POST', corps }));
      if (!controleSeul) surImport();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  };

  const choisir = async (f: File) => {
    if (envoi) return;
    setRapport(null);
    setFichier(null);
    const lu = await lireFichierCsv(f);
    if ('erreur' in lu) return setErreur(lu.erreur);
    setFichier({ nom: f.name, csv: lu.csv });
    // Le fichier du jeu fictif (npm run jeu-fictif, US-412) : la case est cochée d'avance, pour ne pas l'oublier.
    setFictif(/fictif/i.test(f.name));
    await envoyer(lu.csv, true);
  };

  const importe = rapport !== null && rapport.importes !== null;
  return (
    <div>
      <p className="discret">
        Colonnes : date, route, pk, gravite, usager.{' '}
        <a href={ADRESSE_MODELE} download="modele_accidents.csv">
          Télécharger le modèle CSV
        </a>
      </p>
      <ZoneDepot
        nom="Zone de dépôt du fichier des accidents"
        texte={fichier ? `Fichier lu : ${fichier.nom}` : 'Déposez ici le fichier CSV des accidents'}
        formats=".csv"
        accept=".csv,text/csv"
        onFichier={(f) => void choisir(f)}
      />
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {envoi && <p className="discret">{rapport ? 'Import…' : 'Contrôle du fichier…'}</p>}

      {rapport && importe && (
        <p className="ecart-ok" role="status">
          {rapport.importes} accident{s(rapport.importes!)} importé{s(rapport.importes!)}.
          {rapport.erreurs.length > 0 && ` ${rapport.erreurs.length} ligne${s(rapport.erreurs.length)} laissée${s(rapport.erreurs.length)} de côté (ci-dessous).`}
        </p>
      )}
      {rapport && !importe && (
        <p data-testid="bilan">
          <strong>
            {rapport.valides} ligne{s(rapport.valides)} valide{s(rapport.valides)} sur {rapport.total}
          </strong>
          . Rien n'est encore enregistré.
        </p>
      )}
      {rapport && rapport.erreurs.length > 0 && (
        <>
          <h3>
            {rapport.erreurs.length} ligne{s(rapport.erreurs.length)} à corriger
          </h3>
          <ul className="rapport-import">
            {rapport.erreurs.slice(0, ERREURS_AFFICHEES).map((e) => (
              <li key={e.ligne}>
                <strong>ligne {e.ligne} :</strong> {e.motifs.join(' ; ')}
              </li>
            ))}
          </ul>
          {rapport.erreurs.length > ERREURS_AFFICHEES && <p className="discret">… et {rapport.erreurs.length - ERREURS_AFFICHEES} autres.</p>}
        </>
      )}
      {rapport && !importe && fichier && rapport.valides > 0 && (
        <>
          <p>
            <label>
              <input type="checkbox" checked={fictif} onChange={(e) => setFictif(e.target.checked)} /> Ce sont des données fictives (démonstration)
            </label>
          </p>
          <button type="button" className="principal" disabled={envoi} onClick={() => void envoyer(fichier.csv, false)}>
            Importer {rapport.valides > 1 ? `les ${rapport.valides} lignes valides` : 'la ligne valide'}
          </button>
        </>
      )}
    </div>
  );
}
