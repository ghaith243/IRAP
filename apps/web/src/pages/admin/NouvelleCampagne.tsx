/** Création d'une campagne (US-105). */
import { useNavigate } from 'react-router-dom';
import { FormulaireCampagne } from '../../campagnes/FormulaireCampagne';
import { useReferences } from '../../campagnes/references';

export function NouvelleCampagne() {
  const navigate = useNavigate();
  const { references, erreur } = useReferences();

  return (
    <section>
      <h1>Nouvelle campagne</h1>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {!erreur && references === null && <p className="discret">Chargement…</p>}
      {references && (
        <FormulaireCampagne
          references={references}
          termine={(c) => navigate(`/admin/campagnes/${c.id}`)}
          annuler={() => navigate('/admin/campagnes')}
        />
      )}
    </section>
  );
}
