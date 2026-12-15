/** Garde-fous des routes protégées (US-101) : exigerConnexion et exigerRole. */
import type { Role } from '@irap/shared';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import mongoose from 'mongoose';
import { repondreErreur } from '../erreurs';
import { User } from '../models';
import type { ConfigAuth } from './configuration';
import { NOM_COOKIE, lireCookie, lireJeton } from './jeton';

export interface UtilisateurConnecte {
  id: string;
  nom: string;
  email: string;
  roles: Role[];
  /** Mot de passe temporaire à remplacer avant toute autre action. */
  doitChangerMotDePasse: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    utilisateur?: UtilisateurConnecte;
  }
}

/** Seule forme sous laquelle un utilisateur sort de l'API : jamais motDePasseHache. */
export function versUtilisateurPublic(u: {
  _id: unknown;
  nom: string;
  email: string;
  roles: readonly string[];
  doitChangerMotDePasse?: boolean | null;
}): UtilisateurConnecte {
  return {
    id: String(u._id),
    nom: u.nom,
    email: u.email,
    roles: [...u.roles] as Role[],
    doitChangerMotDePasse: u.doitChangerMotDePasse === true,
  };
}

export interface OptionsConnexion {
  /**
   * Laisse passer un compte dont le mot de passe temporaire n'est pas encore changé.
   * Réservé à /auth/me et /auth/mot-de-passe : partout ailleurs, ce compte reçoit 403 mot_de_passe_a_changer.
   */
  autoriserMotDePasseATChanger?: boolean;
}

const refuser = (res: Response) => repondreErreur(res, 401, 'non_connecte', 'Connexion requise');

/**
 * 401 si le cookie manque, si le jeton est invalide, expiré ou d'une ancienne version, ou si l'utilisateur est
 * supprimé ou désactivé. 403 mot_de_passe_a_changer tant que le mot de passe temporaire n'est pas remplacé.
 * L'utilisateur est relu en base à chaque requête : une désactivation agit tout de suite, et ses rôles
 * sont ceux de la base, pas ceux du jeton.
 */
export function exigerConnexion(auth: ConfigAuth, options: OptionsConnexion = {}): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const jeton = lireCookie(req.headers.cookie, NOM_COOKIE);
      const contenu = jeton ? await lireJeton(auth, jeton) : null;
      if (!contenu || !mongoose.isValidObjectId(contenu.sub)) return refuser(res);

      const utilisateur = await User.findById(contenu.sub)
        .select('nom email roles actif versionJeton doitChangerMotDePasse')
        .lean();
      if (!utilisateur || !utilisateur.actif) return refuser(res);
      // lean() n'applique pas les valeurs par défaut : un compte d'avant US-102 n'a pas de versionJeton (= 0).
      if (contenu.version !== (utilisateur.versionJeton ?? 0)) return refuser(res);

      req.utilisateur = versUtilisateurPublic(utilisateur);
      if (req.utilisateur.doitChangerMotDePasse && !options.autoriserMotDePasseATChanger) {
        return repondreErreur(res, 403, 'mot_de_passe_a_changer', 'Vous devez changer votre mot de passe temporaire avant de continuer');
      }
      next();
    } catch (erreur) {
      next(erreur);
    }
  };
}

/** 403 si l'utilisateur n'a aucun des rôles demandés (il peut en cumuler plusieurs). À placer après exigerConnexion. */
export function exigerRole(...roles: Role[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.utilisateur) return refuser(res);
    if (!req.utilisateur.roles.some((r) => roles.includes(r))) {
      return repondreErreur(res, 403, 'interdit', "Vous n'avez pas le droit d'effectuer cette action");
    }
    next();
  };
}
