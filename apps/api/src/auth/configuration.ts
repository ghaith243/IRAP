/** Réglages de l'authentification (US-101), lus dans l'environnement et vérifiés au démarrage. */

export interface ConfigAuth {
  /** Clé HS256 de signature des jetons. */
  secret: Uint8Array;
  /** Durée de vie du jeton (et du cookie), en secondes. */
  dureeSecondes: number;
  /** Cookie « Secure » (HTTPS uniquement) : true derrière HTTPS. */
  cookieSecure: boolean;
  /** Essais de connexion autorisés par fenêtre et par adresse IP. */
  limiteEssais: number;
  /** Largeur de la fenêtre de comptage des essais, en millisecondes. */
  fenetreMs: number;
}

export const SECRET_LONGUEUR_MIN = 32;
export const PREFIXE_SECRET_EXEMPLE = 'remplacez-moi';

/** Refuse un secret absent, trop court ou resté à la valeur d'exemple de .env.example. */
export function verifierSecret(secret: string | undefined): string {
  const consigne = "Générez-en un avec : node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\" puis mettez-le dans .env";
  if (!secret || secret.trim() === '') throw new Error(`JWT_SECRET manque. ${consigne}`);
  if (secret.length < SECRET_LONGUEUR_MIN) {
    throw new Error(`JWT_SECRET est trop court (${SECRET_LONGUEUR_MIN} caractères au minimum). ${consigne}`);
  }
  if (secret.startsWith(PREFIXE_SECRET_EXEMPLE)) {
    throw new Error(`JWT_SECRET est encore la valeur d'exemple de .env.example. ${consigne}`);
  }
  return secret;
}

/** « 12h », « 30m », « 45s » ou « 7d » → secondes. */
export function dureeEnSecondes(texte: string): number {
  const m = /^(\d+)\s*([smhd])$/.exec(texte.trim());
  if (!m) throw new Error(`JWT_DUREE illisible : « ${texte} ». Exemples : 30m, 12h, 7d`);
  const unite = { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as 's' | 'm' | 'h' | 'd'];
  const secondes = Number(m[1]) * unite;
  if (secondes <= 0) throw new Error('JWT_DUREE doit être positive');
  return secondes;
}

/** Lit et vérifie les réglages ; lève une erreur claire s'il manque quelque chose. */
export function lireConfigAuth(env: NodeJS.ProcessEnv = process.env): ConfigAuth {
  return {
    secret: new TextEncoder().encode(verifierSecret(env.JWT_SECRET)),
    dureeSecondes: dureeEnSecondes(env.JWT_DUREE?.trim() || '12h'),
    cookieSecure: env.COOKIE_SECURE?.trim().toLowerCase() === 'true',
    limiteEssais: 10,
    fenetreMs: 15 * 60 * 1000,
  };
}
