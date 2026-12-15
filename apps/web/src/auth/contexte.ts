import type { Role } from '@irap/shared';
import { createContext, useContext } from 'react';

export interface Utilisateur {
  id: string;
  nom: string;
  email: string;
  roles: Role[];
  /** Mot de passe temporaire à remplacer avant toute autre action. */
  doitChangerMotDePasse: boolean;
}

export interface ContexteAuth {
  /** null : personne n'est connecté. */
  utilisateur: Utilisateur | null;
  /** true tant qu'on ignore si une session existe (premier GET /auth/me). */
  chargement: boolean;
  /** Lève une ErreurApi si les identifiants sont refusés ; renvoie l'utilisateur connecté. */
  connexion: (email: string, motDePasse: string) => Promise<Utilisateur>;
  /** Met à jour l'utilisateur affiché (après un changement de mot de passe, par exemple). */
  remplacerUtilisateur: (u: Utilisateur) => void;
  deconnexion: () => Promise<void>;
}

export const Auth = createContext<ContexteAuth | null>(null);

export function useAuth(): ContexteAuth {
  const contexte = useContext(Auth);
  if (!contexte) throw new Error('useAuth doit être utilisé dans <FournisseurAuth>');
  return contexte;
}
