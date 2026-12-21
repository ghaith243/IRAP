/** Sections d'analyse du risque d'une route et leurs accidents, rattachés par leur PK (F4.4, US-404). */
import type { SectionsRoute as Sections } from '@irap/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { pk } from '../format';

const km = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 3 });

export function SectionsRoute({ route }: { route: { id: string } }) {
  const [donnees, setDonnees] = useState<Sections | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<Sections>(`/routes/${route.id}/sections`)
      .then((d) => actif && setDonnees(d))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [route.id]);

  if (erreur) {
    return (
      <p className="alerte" role="alert">
        {erreur}
      </p>
    );
  }
  if (!donnees) return null;
  const total = donnees.sections.reduce((n, s) => n + s.accidents.total, 0);
  const derniere = donnees.sections.at(-1);
  const courte = derniere && donnees.sections.length > 1 && derniere.longueurKm < donnees.longueurKm;

  return (
    <section data-testid="sections">
      <h2>Sections d'analyse du risque</h2>
      <p className="discret">
        {donnees.sections.length} section{donnees.sections.length > 1 ? 's' : ''} de {km(donnees.longueurKm)} km à partir du PK {pk(donnees.route.pkDebut)}
        {courte && <> ; la dernière fait {km(derniere.longueurKm)} km et compte pour sa vraie longueur</>}. Chaque accident va dans la section qui
        contient son PK. {total} accident{total > 1 ? 's' : ''} sur la route, toutes années confondues. La longueur
        se change dans <Link to="/admin/parametres">Paramètres</Link>.
      </p>
      {donnees.horsRoute > 0 && (
        <p className="alerte" role="alert">
          {donnees.horsRoute} accident{donnees.horsRoute > 1 ? 's ont un PK' : ' a un PK'} hors de la route : il{donnees.horsRoute > 1 ? 's ne sont' : ' n’est'} dans aucune
          section.
        </p>
      )}
      <div className="defile">
        <table className="comptes tableau-cartes">
          <thead>
            <tr>
              <th>Section</th>
              <th>PK</th>
              <th>Longueur (km)</th>
              <th>Accidents</th>
              <th>Décès</th>
              <th>Blessés graves</th>
              <th>Blessés légers</th>
            </tr>
          </thead>
          <tbody>
            {donnees.sections.map((s) => (
              <tr key={s.numero}>
                <td data-libelle="Section">{s.numero}</td>
                <td data-libelle="PK">
                  {pk(s.pkDebut)} à {pk(s.pkFin)}
                </td>
                <td data-libelle="Longueur (km)">{km(s.longueurKm)}</td>
                <td data-libelle="Accidents">
                  <strong>{s.accidents.total}</strong>
                </td>
                <td data-libelle="Décès">{s.accidents.deces}</td>
                <td data-libelle="Blessés graves">{s.accidents.blessure_grave}</td>
                <td data-libelle="Blessés légers">{s.accidents.blessure_legere}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
