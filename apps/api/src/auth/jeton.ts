/** Jeton de session HS256 (jose) et cookie httpOnly qui le transporte (US-101). */
import type { Role } from '@irap/shared';
import type { CookieOptions } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import type { ConfigAuth } from './configuration';

export const NOM_COOKIE = 'irap_session';

export interface ContenuJeton {
  /** Identifiant de l'utilisateur. */
  sub: string;
  roles: Role[];
  /** Version du jeton de l'utilisateur à la création : refusé si elle ne correspond plus à celle de la base. */
  version: number;
}

export async function creerJeton(
  auth: ConfigAuth,
  utilisateur: { id: string; roles: readonly Role[]; versionJeton?: number },
): Promise<string> {
  return new SignJWT({ roles: [...utilisateur.roles], ver: utilisateur.versionJeton ?? 0 })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(utilisateur.id)
    .setIssuedAt()
    .setExpirationTime(`${auth.dureeSecondes}s`)
    .sign(auth.secret);
}

/** Vérifie signature (HS256 uniquement) et expiration ; renvoie null au moindre défaut. */
export async function lireJeton(auth: ConfigAuth, jeton: string): Promise<ContenuJeton | null> {
  try {
    const { payload } = await jwtVerify(jeton, auth.secret, { algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string' || !Array.isArray(payload.roles)) return null;
    // Un jeton sans « ver » (émis avant US-102) vaut version 0, celle d'un compte jamais modifié.
    const version = typeof payload.ver === 'number' ? payload.ver : 0;
    return { sub: payload.sub, roles: payload.roles as Role[], version };
  } catch {
    return null;
  }
}

/** Cookie illisible par JavaScript, jamais envoyé à un autre site, limité à l'API. */
export function optionsCookie(auth: ConfigAuth): CookieOptions {
  return { httpOnly: true, sameSite: 'strict', path: '/api', secure: auth.cookieSecure };
}

/** Valeur d'un cookie dans l'en-tête Cookie, ou undefined. */
export function lireCookie(entete: string | undefined, nom: string): string | undefined {
  if (!entete) return undefined;
  for (const morceau of entete.split(';')) {
    const i = morceau.indexOf('=');
    if (i > 0 && morceau.slice(0, i).trim() === nom) {
      try {
        return decodeURIComponent(morceau.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
