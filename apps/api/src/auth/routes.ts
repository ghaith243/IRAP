/** POST /auth/login, GET /auth/me, POST /auth/logout (US-101), PATCH /auth/mot-de-passe (US-102). */
import { erreurMotDePasse } from '@irap/shared';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { repondreErreur } from '../erreurs';
import { User } from '../models';
import type { ConfigAuth } from './configuration';
import { NOM_COOKIE, creerJeton, optionsCookie } from './jeton';
import { exigerConnexion, versUtilisateurPublic } from './middleware';

export const MESSAGE_IDENTIFIANTS = 'Email ou mot de passe incorrect';
export const COUT_BCRYPT_COMPTES = 10;
const COUT_BCRYPT = COUT_BCRYPT_COMPTES; // le même que « npm run seed »

/** Hachage factice : un email inconnu coûte le même temps de calcul qu'un mot de passe faux. */
const HACHAGE_FACTICE = bcrypt.hashSync(randomBytes(16).toString('hex'), COUT_BCRYPT);

/** Valide le corps de la requête de connexion. Renvoie les champs fautifs, ou null si tout va bien. */
export function erreursCorpsConnexion(corps: unknown): Record<string, string> | null {
  const c = (corps ?? {}) as Record<string, unknown>;
  const champs: Record<string, string> = {};
  if (typeof c.email !== 'string' || c.email.trim() === '' || c.email.length > 254) champs.email = "L'email est obligatoire";
  if (typeof c.motDePasse !== 'string' || c.motDePasse === '' || c.motDePasse.length > 200) {
    champs.motDePasse = 'Le mot de passe est obligatoire';
  }
  return Object.keys(champs).length > 0 ? champs : null;
}

export function routesAuth(auth: ConfigAuth): Router {
  const routeur = Router();

  // 10 essais (échoués seulement) par 15 min et par adresse IP. Le compteur est propre à cette application,
  // et chaque route a le sien : changer de mot de passe ne consomme pas les essais de connexion.
  const creerLimiteur = () =>
    rateLimit({
      windowMs: auth.fenetreMs,
      limit: auth.limiteEssais,
      // Une connexion réussie ne compte pas : toute l’équipe peut partager le même Wi-Fi pendant la démo.
      skipSuccessfulRequests: true,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) =>
        repondreErreur(res, 429, 'trop_de_tentatives', 'Trop de tentatives de connexion : réessayez dans quelques minutes'),
    });
  const limiteur = creerLimiteur();
  const limiteurMotDePasse = creerLimiteur();

  routeur.post('/login', limiteur, async (req, res, next) => {
    try {
      const champs = erreursCorpsConnexion(req.body);
      if (champs) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', champs);
      const { email, motDePasse } = req.body as { email: string; motDePasse: string };

      const utilisateur = await User.findOne({ email: email.trim().toLowerCase() }).select('+motDePasseHache').lean();
      // Un seul bcrypt.compare dans tous les cas : même temps de réponse, même message.
      const correct = await bcrypt.compare(motDePasse, utilisateur?.motDePasseHache ?? HACHAGE_FACTICE);
      if (!utilisateur || !utilisateur.actif || !correct) {
        return repondreErreur(res, 401, 'identifiants_invalides', MESSAGE_IDENTIFIANTS);
      }

      await User.updateOne({ _id: utilisateur._id }, { $set: { derniereConnexion: new Date() } });
      const publique = versUtilisateurPublic(utilisateur);
      const jeton = await creerJeton(auth, { ...publique, versionJeton: utilisateur.versionJeton ?? 0 });
      res.cookie(NOM_COOKIE, jeton, { ...optionsCookie(auth), maxAge: auth.dureeSecondes * 1000 });
      res.json({ utilisateur: publique });
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/me', exigerConnexion(auth, { autoriserMotDePasseATChanger: true }), (req, res) => {
    res.json({ utilisateur: req.utilisateur });
  });

  // Pour tout utilisateur connecté, y compris celui qui doit remplacer son mot de passe temporaire.
  routeur.patch('/mot-de-passe', limiteurMotDePasse, exigerConnexion(auth, { autoriserMotDePasseATChanger: true }), async (req, res, next) => {
    try {
      const c = (req.body ?? {}) as Record<string, unknown>;
      const champs: Record<string, string> = {};
      if (typeof c.ancien !== 'string' || c.ancien === '' || c.ancien.length > 200) champs.ancien = "L'ancien mot de passe est obligatoire";
      const refus = erreurMotDePasse(c.nouveau);
      if (refus) champs.nouveau = refus;
      if (Object.keys(champs).length > 0) return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', champs);
      const { ancien, nouveau } = c as { ancien: string; nouveau: string };

      const utilisateur = await User.findById(req.utilisateur!.id).select('+motDePasseHache versionJeton').lean();
      if (!utilisateur) return repondreErreur(res, 401, 'non_connecte', 'Connexion requise');
      if (!(await bcrypt.compare(ancien, utilisateur.motDePasseHache))) {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { ancien: "L'ancien mot de passe est incorrect" });
      }
      if (nouveau === ancien) {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { nouveau: "Le nouveau mot de passe doit différer de l'ancien" });
      }

      const apres = await User.findByIdAndUpdate(
        utilisateur._id,
        {
          $set: { motDePasseHache: await bcrypt.hash(nouveau, COUT_BCRYPT), doitChangerMotDePasse: false },
          $inc: { versionJeton: 1 },
        },
        { returnDocument: 'after' },
      ).lean();
      if (!apres) return repondreErreur(res, 401, 'non_connecte', 'Connexion requise');

      // Les autres sessions de ce compte tombent ; celle-ci reçoit un jeton de la nouvelle version et reste ouverte.
      const publique = versUtilisateurPublic(apres);
      res.cookie(NOM_COOKIE, await creerJeton(auth, { ...publique, versionJeton: apres.versionJeton }), {
        ...optionsCookie(auth),
        maxAge: auth.dureeSecondes * 1000,
      });
      res.json({ utilisateur: publique });
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.post('/logout', (_req, res) => {
    res.clearCookie(NOM_COOKIE, optionsCookie(auth));
    res.status(204).end();
  });

  return routeur;
}
