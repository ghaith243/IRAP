import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { appelApi } from '../api';
import { useAuth } from '../auth/contexte';

interface Sante {
  api: string;
  mongo: string;
  ia: string;
  version: string;
}

interface RouteResume {
  _id: string;
  nom: string;
  classe: string;
  pkDebut: number;
  pkFin: number;
  demo?: boolean;
}

function Pastille({ etat }: { etat: string | undefined }) {
  const ok = etat === 'ok';
  return <span className={`pastille ${ok ? 'ok' : 'ko'}`}>{etat ?? '…'}</span>;
}

export function Accueil() {
  // La liste des routes est réservée aux administrateurs (GET /routes) : les autres rôles ne la demandent pas.
  const { utilisateur } = useAuth();
  const voitLesRoutes = utilisateur?.roles.includes('administrateur') ?? false;
  const [sante, setSante] = useState<Sante | null>(null);
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [routes, setRoutes] = useState<RouteResume[] | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<Sante>('/health')
      .then((s) => actif && setSante(s))
      .catch((e: Error) => actif && setErreurApi(e.message));
    // Une réponse 401 ici renvoie vers /connexion (voir FournisseurAuth).
    if (voitLesRoutes) {
      appelApi<RouteResume[]>('/routes')
        .then((liste) => actif && setRoutes(liste))
        .catch(() => actif && setRoutes([]));
    }
    return () => {
      actif = false;
    };
  }, [voitLesRoutes]);

  return (
    <section>
      <h1>Plateforme d'évaluation de la sécurité des routes</h1>
      <p className="discret">Méthode iRAP · gouvernorat de Médenine · sprint 0</p>

      <h2>État des services</h2>
      {erreurApi ? (
        <p className="alerte">
          L'API ne répond pas ({erreurApi}). Lancez-la avec <code>npm run dev</code> ou <code>docker compose up</code>.
        </p>
      ) : (
        <table className="etat">
          <tbody>
            <tr>
              <td>API Node</td>
              <td>
                <Pastille etat={sante?.api} />
              </td>
            </tr>
            <tr>
              <td>MongoDB</td>
              <td>
                <Pastille etat={sante?.mongo} />
              </td>
            </tr>
            <tr>
              <td>Service IA (simulé)</td>
              <td>
                <Pastille etat={sante?.ia} />
              </td>
            </tr>
          </tbody>
        </table>
      )}

      {voitLesRoutes && <h2>Routes en base</h2>}
      {voitLesRoutes && routes === null && <p>Chargement…</p>}
      {routes?.length === 0 && (
        <p className="discret">
          Aucune route. Remplissez la base avec <code>npm run seed</code>.
        </p>
      )}
      {routes && routes.length > 0 && (
        <ul>
          {routes.map((r) => (
            <li key={r._id}>
              {r.nom} ({r.classe}), PK {r.pkDebut} à {r.pkFin}
              {r.demo && <span className="discret"> · tracé de démonstration</span>}
            </li>
          ))}
        </ul>
      )}

      <h2>Tester la collecte sur téléphone</h2>
      <p>
        La page <Link to="/test-pwa">Test PWA</Link> vérifie la caméra, le GPS, l'écran maintenu allumé et la photo
        automatique tous les X mètres (story TS-03).
      </p>
    </section>
  );
}
