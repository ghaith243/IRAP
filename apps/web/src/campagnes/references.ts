/** Les listes dont les écrans de campagnes ont besoin : les routes et les collecteurs actifs. */
import type { CompteUtilisateur, RouteResume } from '@irap/shared';
import { useEffect, useState } from 'react';
import { appelApi } from '../api';
import { messageErreur } from '../erreurs';

export interface References {
  routes: RouteResume[];
  collecteurs: CompteUtilisateur[];
}

export function useReferences(): { references: References | null; erreur: string | null } {
  const [references, setReferences] = useState<References | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    Promise.all([appelApi<RouteResume[]>('/routes'), appelApi<CompteUtilisateur[]>('/users?role=collecteur&actif=true')])
      .then(([routes, collecteurs]) => actif && setReferences({ routes, collecteurs }))
      .catch((e: unknown) => actif && setErreur(messageErreur(e)));
    return () => {
      actif = false;
    };
  }, []);

  return { references, erreur };
}
