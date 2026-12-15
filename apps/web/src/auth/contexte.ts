import type { Role } from '@irap/shared';
import { createContext, useContext } from 'react';

export interface Utilisateur {
  id: string;
  nom: string;
  email: string;
  roles: Role[];
}

export interface ContexteAuth {
  /** null : personne n'est connecté. */
  utilisateur: Utilisateur | null;
  /** true tant qu'on ignore si une session existe (premier GET /auth/me). */
  chargement: boolean;
  /** Lève une ErreurApi si les identifiants sont refusés. */
  connexion: (email: string, motDePasse: string) => Promise<Utilisateur>;
  deconnexion: () => Promise<void>;
}

export const Auth = createContext<ContexteAuth | null>(null);

export function useAuth(): ContexteAuth {
  const contexte = useContext(Auth);
  if (!contexte) throw new Error('useAuth doit être utilisé dans <FournisseurAuth>');
  return contexte;
}
