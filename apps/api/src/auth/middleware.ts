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
}

declare module 'express-serve-static-core' {
  interface Request {
    utilisateur?: UtilisateurConnecte;
  }
}

/** Seule forme sous laquelle un utilisateur sort de l'API : jamais motDePasseHache. */
export function versUtilisateurPublic(u: { _id: unknown; nom: string; email: string; roles: readonly string[] }): UtilisateurConnecte {
  return { id: String(u._id), nom: u.nom, email: u.email, roles: [...u.roles] as Role[] };
}

const refuser = (res: Response) => repondreErreur(res, 401, 'non_connecte', 'Connexion requise');

/**
 * 401 si le cookie manque, si le jeton est invalide ou expiré, ou si l'utilisateur est supprimé ou désactivé.
 * L'utilisateur est relu en base à chaque requête : une désactivation agit tout de suite, et ses rôles
 * sont ceux de la base, pas ceux du jeton.
 */
export function exigerConnexion(auth: ConfigAuth): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const jeton = lireCookie(req.headers.cookie, NOM_COOKIE);
      const contenu = jeton ? await lireJeton(auth, jeton) : null;
      if (!contenu || !mongoose.isValidObjectId(contenu.sub)) return refuser(res);

      const utilisateur = await User.findById(contenu.sub).select('nom email roles actif').lean();
      if (!utilisateur || !utilisateur.actif) return refuser(res);

      req.utilisateur = versUtilisateurPublic(utilisateur);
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
