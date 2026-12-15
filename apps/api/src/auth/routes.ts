/** POST /auth/login, GET /auth/me, POST /auth/logout (US-101). */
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
const COUT_BCRYPT = 10; // le même que « npm run seed »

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

  // 10 essais (réussis ou non) par 15 min et par adresse IP. Le compteur est propre à cette application.
  const limiteur = rateLimit({
    windowMs: auth.fenetreMs,
    limit: auth.limiteEssais,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) =>
      repondreErreur(res, 429, 'trop_de_tentatives', 'Trop de tentatives de connexion : réessayez dans quelques minutes'),
  });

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

      const publique = versUtilisateurPublic(utilisateur);
      const jeton = await creerJeton(auth, publique);
      res.cookie(NOM_COOKIE, jeton, { ...optionsCookie(auth), maxAge: auth.dureeSecondes * 1000 });
      res.json({ utilisateur: publique });
    } catch (erreur) {
      next(erreur);
    }
  });

  routeur.get('/me', exigerConnexion(auth), (req, res) => {
    res.json({ utilisateur: req.utilisateur });
  });

  routeur.post('/logout', (_req, res) => {
    res.clearCookie(NOM_COOKIE, optionsCookie(auth));
    res.status(204).end();
  });

  return routeur;
}
