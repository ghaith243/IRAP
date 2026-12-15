import { Link } from 'react-router-dom';
import { useAuth } from '../auth/contexte';
import { pageAccueilPour } from '../menu';

export function AccesRefuse() {
  const { utilisateur } = useAuth();
  return (
    <section>
      <h1>Accès refusé</h1>
      <p role="alert">Votre compte n'a pas le rôle nécessaire pour ouvrir cette page.</p>
      <p>
        <Link to={utilisateur ? pageAccueilPour(utilisateur.roles) : '/'}>Retour</Link>
      </p>
    </section>
  );
}
