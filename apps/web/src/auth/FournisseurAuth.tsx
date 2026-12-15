import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErreurApi, appelApi, definirSurNonConnecte } from '../api';
import { Auth, type ContexteAuth, type Utilisateur } from './contexte';

/** Garde l'utilisateur connecté : GET /auth/me au chargement, puis connexion() et deconnexion(). */
export function FournisseurAuth({ children }: { children: ReactNode }) {
  const [utilisateur, setUtilisateur] = useState<Utilisateur | null>(null);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    let actif = true;
    // Toute réponse 401 de l'API efface l'utilisateur : les pages protégées renvoient alors vers /connexion.
    definirSurNonConnecte(() => actif && setUtilisateur(null));
    appelApi<{ utilisateur: Utilisateur }>('/auth/me')
      .then((r) => actif && setUtilisateur(r.utilisateur))
      .catch((e: unknown) => {
        // 401 : pas de session. Autre erreur (API éteinte…) : on reste déconnecté, la page de connexion l'expliquera.
        if (!(e instanceof ErreurApi)) console.error(e);
      })
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
      definirSurNonConnecte(null);
    };
  }, []);

  const connexion = useCallback(async (email: string, motDePasse: string) => {
    const r = await appelApi<{ utilisateur: Utilisateur }>('/auth/login', { methode: 'POST', corps: { email, motDePasse } });
    setUtilisateur(r.utilisateur);
    return r.utilisateur;
  }, []);

  const deconnexion = useCallback(async () => {
    try {
      await appelApi('/auth/logout', { methode: 'POST' });
    } finally {
      // Même si l'API ne répond pas, on quitte l'état « connecté » côté écran.
      setUtilisateur(null);
    }
  }, []);

  const valeur = useMemo<ContexteAuth>(
    () => ({ utilisateur, chargement, connexion, deconnexion, remplacerUtilisateur: setUtilisateur }),
    [utilisateur, chargement, connexion, deconnexion],
  );
  return <Auth.Provider value={valeur}>{children}</Auth.Provider>;
}
