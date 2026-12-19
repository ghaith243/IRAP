/** Images d'entraînement de l'IA (F2.10, IA-201) : le valideur annote, l'administrateur suit l'avancement et exporte le CSV. */
import type { AvancementAnnotation } from '@irap/shared';
import { useEffect, useState } from 'react';
import { Annotateur } from '../annotation/Annotateur';
import { appelApi } from '../api';
import { useAuth } from '../auth/contexte';
import { messageErreur } from '../erreurs';

export function Annotation() {
  const { utilisateur } = useAuth();
  const [avancement, setAvancement] = useState<AvancementAnnotation | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const annote = utilisateur?.roles.includes('valideur') ?? false;
  const exporte = utilisateur?.roles.includes('administrateur') ?? false;

  // L'annotateur reçoit l'avancement avec chaque image ; l'administrateur seul le demande ici.
  useEffect(() => {
    if (annote) return;
    let actif = true;
    appelApi<AvancementAnnotation>('/annotation/avancement')
      .then((a) => actif && setAvancement(a))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, [annote]);

  const restantes = avancement ? avancement.total - avancement.annotees - avancement.ecartees : 0;
  return (
    <section>
      <h1>Images d'entraînement</h1>
      {erreur && (
        <p className="alerte" role="alert">
          {erreur}
        </p>
      )}
      {avancement && (
        <p className="discret">
          <strong data-testid="avancement">
            {avancement.annotees} / {avancement.total} images annotées
          </strong>
          {avancement.ecartees > 0 && ` · ${avancement.ecartees} écartée${avancement.ecartees > 1 ? 's' : ''}`}
          {` · ${restantes} restante${restantes > 1 ? 's' : ''}`}
        </p>
      )}
      {exporte && (
        <p>
          <a className="bouton" href="/api/v1/annotation/export.csv" download="annotations.csv">
            Télécharger les annotations (CSV)
          </a>
        </p>
      )}
      {annote && <Annotateur surAvancement={setAvancement} />}
    </section>
  );
}
