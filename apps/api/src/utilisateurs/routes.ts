/** Gestion des comptes (US-102) : GET /users, POST /users, PATCH /users/:id. Réservé aux administrateurs (voir app.ts). */
import { ROLES, type CompteUtilisateur, type Role } from '@irap/shared';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import mongoose from 'mongoose';
import { COUT_BCRYPT_COMPTES } from '../auth/routes';
import { repondreErreur } from '../erreurs';
import { User } from '../models';
import { memesRoles, refusGardeFou, validerCompte } from './validation';

interface CompteBase {
  _id: unknown;
  nom: string;
  email: string;
  roles: readonly string[];
  actif: boolean;
  doitChangerMotDePasse?: boolean | null;
  derniereConnexion?: Date | null;
}

/** Seule forme sous laquelle un compte sort de cette API : jamais motDePasseHache ni versionJeton. */
export function versCompte(u: CompteBase): CompteUtilisateur {
  return {
    id: String(u._id),
    nom: u.nom,
    email: u.email,
    roles: [...u.roles] as Role[],
    actif: u.actif,
    doitChangerMotDePasse: u.doitChangerMotDePasse === true,
    derniereConnexion: u.derniereConnexion ? u.derniereConnexion.toISOString() : null,
  };
}

const erreurDoublon = (e: unknown) => (e as { code?: number } | null)?.code === 11000;
const reponseDoublon = (res: Parameters<typeof repondreErreur>[0]) =>
  repondreErreur(res, 409, 'email_deja_utilise', 'Un compte utilise déjà cet email', { email: 'Cet email est déjà utilisé' });

export function routesUtilisateurs(): Router {
  const routeur = Router();

  routeur.get('/', async (req, res, next) => {
    try {
      const filtre: Record<string, unknown> = {};
      const { role, actif } = req.query;
      if (role !== undefined) {
        if (typeof role !== 'string' || !(ROLES as readonly string[]).includes(role)) {
          return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { role: `Un rôle parmi : ${ROLES.join(', ')}` });
        }
        filtre.roles = role;
      }
      if (actif !== undefined) {
        if (actif !== 'true' && actif !== 'false') {
          return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { actif: 'true ou false' });
        }
        filtre.actif = actif === 'true';
      }
      const comptes = await User.find(filtre)
        .select('nom email roles actif doitChangerMotDePasse derniereConnexion')
        .sort({ nom: 1, email: 1 })
        .lean();
      res.json(comptes.map(versCompte));
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/', async (req, res, next) => {
    try {
      const verdict = validerCompte(req.body, true);
      if ('champs' in verdict) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', verdict.champs);
      const { nom, email, roles, motDePasseTemporaire } = verdict.donnees as Required<typeof verdict.donnees>;

      if (await User.exists({ email })) return reponseDoublon(res);
      try {
        const cree = await User.create({
          nom,
          email,
          roles,
          motDePasseHache: await bcrypt.hash(motDePasseTemporaire, COUT_BCRYPT_COMPTES),
          actif: true,
          doitChangerMotDePasse: true,
        });
        res.status(201).json(versCompte(cree));
      } catch (e) {
        // Deux créations simultanées avec le même email : l'index unique tranche.
        if (erreurDoublon(e)) return reponseDoublon(res);
        throw e;
      }
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.patch('/:id', async (req, res, next) => {
    try {
      const { id } = req.params;
      if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) {
        return repondreErreur(res, 404, 'introuvable', 'Compte introuvable');
      }
      const verdict = validerCompte(req.body, false);
      if ('champs' in verdict) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', verdict.champs);
      const { nom, email, roles, actif, motDePasseTemporaire } = verdict.donnees;

      const cible = await User.findById(id).select('nom email roles actif').lean();
      if (!cible) return repondreErreur(res, 404, 'introuvable', 'Compte introuvable');

      const autres = await User.countDocuments({ _id: { $ne: cible._id }, actif: true, roles: 'administrateur' });
      const refus = refusGardeFou(
        req.utilisateur!.id,
        { id: String(cible._id), roles: cible.roles as Role[], actif: cible.actif },
        { roles, actif },
        autres,
      );
      if (refus) return repondreErreur(res, 409, 'garde_fou_administrateur', refus);

      const modifs: Record<string, unknown> = {};
      if (nom !== undefined) modifs.nom = nom;
      if (email !== undefined) modifs.email = email;
      if (roles !== undefined) modifs.roles = roles;
      if (actif !== undefined) modifs.actif = actif;
      // Les jetons déjà émis cessent de valoir quand les droits ou le mot de passe changent, ou quand le compte est coupé.
      let invalider = false;
      if (roles !== undefined && !memesRoles(roles, cible.roles)) invalider = true;
      if (actif === false && cible.actif) invalider = true;
      if (motDePasseTemporaire !== undefined) {
        modifs.motDePasseHache = await bcrypt.hash(motDePasseTemporaire, COUT_BCRYPT_COMPTES);
        modifs.doitChangerMotDePasse = true;
        invalider = true;
      }

      try {
        const apres = await User.findByIdAndUpdate(
          cible._id,
          { $set: modifs, ...(invalider ? { $inc: { versionJeton: 1 } } : {}) },
          { returnDocument: 'after', runValidators: true },
        ).lean();
        if (!apres) return repondreErreur(res, 404, 'introuvable', 'Compte introuvable');
        res.json(versCompte(apres));
      } catch (e) {
        if (erreurDoublon(e)) return reponseDoublon(res);
        throw e;
      }
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
