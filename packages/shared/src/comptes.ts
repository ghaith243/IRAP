/** Comptes utilisateurs (US-102) : formes échangées entre l'API et l'écran d'administration, et règle du mot de passe. */
import type { Role } from './domaine';

/** Longueurs acceptées pour un mot de passe (bcrypt ignore tout ce qui dépasse 72 octets). */
export const MOT_DE_PASSE_MIN = 8;
export const MOT_DE_PASSE_MAX = 72;

/**
 * Message d'erreur si le mot de passe est refusé, sinon null.
 * La limite de bcrypt est de 72 *octets* : un caractère accentué en compte 2, d'où le contrôle des deux.
 */
export function erreurMotDePasse(motDePasse: unknown): string | null {
  if (typeof motDePasse !== 'string') return 'Le mot de passe est obligatoire';
  if (motDePasse.length < MOT_DE_PASSE_MIN) return `Le mot de passe doit faire au moins ${MOT_DE_PASSE_MIN} caractères`;
  if (motDePasse.length > MOT_DE_PASSE_MAX || new TextEncoder().encode(motDePasse).length > MOT_DE_PASSE_MAX) {
    return `Le mot de passe doit faire ${MOT_DE_PASSE_MAX} caractères au plus (les lettres accentuées en comptent deux)`;
  }
  return null;
}

/** Un compte tel que le voit l'administrateur (GET /users). Jamais de mot de passe, même haché. */
export interface CompteUtilisateur {
  id: string;
  nom: string;
  email: string;
  roles: Role[];
  actif: boolean;
  /** Le compte doit encore changer son mot de passe temporaire. */
  doitChangerMotDePasse: boolean;
  /** Date ISO 8601 de la dernière connexion réussie, null si jamais connecté. */
  derniereConnexion: string | null;
}

export interface CorpsNouveauCompte {
  nom: string;
  email: string;
  roles: Role[];
  motDePasseTemporaire: string;
}

/** Corps de PATCH /users/:id : seuls les champs présents changent. */
export interface CorpsModificationCompte {
  nom?: string;
  email?: string;
  roles?: Role[];
  actif?: boolean;
  /** Réinitialisation : le compte devra le changer à sa prochaine connexion. */
  motDePasseTemporaire?: string;
}
