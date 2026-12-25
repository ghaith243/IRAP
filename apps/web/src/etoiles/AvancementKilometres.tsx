/** Compteurs de kilomètres et barre d'avancement, pour la campagne et pour sa route (F3.10, US-310). */
import { partValidee, type AvancementKm, type Kilometres } from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';
import { nombre } from '../format';

function Compteurs({ titre, k }: { titre: string; k: Kilometres }) {
  const pourcent = Math.round(partValidee(k) * 100);
  return (
    <p>
      <strong>{titre} :</strong> {nombre(k.photographies, 1)} km photographiés · {nombre(k.valides, 1)} km validés · {nombre(k.restants, 1)} km à valider
      <br />
      <progress value={pourcent} max={100} aria-label={`Validation, ${titre}`} /> {pourcent} % validé
    </p>
  );
}

export function AvancementKilometres({ campagne }: { campagne: string }) {
  const [reponse, setReponse] = useState<{ campagne: string; avancement?: AvancementKm; erreur?: string } | null>(null);

  useEffect(() => {
    let actif = true;
    appelApi<AvancementKm>(`/campaigns/${campagne}/progress`)
      .then((avancement) => actif && setReponse({ campagne, avancement }))
      .catch((e: unknown) => actif && setReponse({ campagne, erreur: messageErreur(e) }));
    return () => {
      actif = false;
    };
  }, [campagne]);

  if (reponse?.campagne !== campagne) return null;
  const { avancement, erreur } = reponse;
  if (!avancement) {
    return (
      <p className="alerte" role="alert">
        {erreur}
      </p>
    );
  }
  return (
    <div data-testid="avancement-km">
      <Compteurs titre="Cette campagne" k={avancement.campagne} />
      <Compteurs titre="Toute la route" k={avancement.route} />
    </div>
  );
}
