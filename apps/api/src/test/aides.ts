/** Aides communes aux tests qui passent par l'API complète (comptes, accès, mots de passe). */
import { ROLES, type Role } from '@irap/shared';
import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../app';
import { lireConfigAuth } from '../auth/configuration';
import { NOM_COOKIE } from '../auth/jeton';
import { User } from '../models';

export const auth = lireConfigAuth({ JWT_SECRET: 'secret-de-test-assez-long-pour-etre-accepte-123' });
export const MOT_DE_PASSE = 'un-mot-de-passe-de-test';
const HACHE = bcrypt.hashSync(MOT_DE_PASSE, 4); // coût minimal : tests rapides

/** Dossier temporaire où l'application de test range les photos reçues. */
export const PHOTOS_DIR_TEST = mkdtempSync(path.join(tmpdir(), 'irap-photos-'));

/** Le plus petit contenu que l'API reconnaît comme un JPEG. */
export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

export const metadonneesPhoto = (campagne: string, extra: Record<string, unknown> = {}) => ({
  clientId: crypto.randomUUID(),
  campagne,
  route: 'r',
  lat: 33.35,
  lon: 10.55,
  precisionM: 5,
  capDeg: null,
  vitesseKmh: 62.5,
  prisLe: '2026-12-20T08:00:00.000Z',
  ...extra,
});

/** Une application neuve à chaque appel : les compteurs d'essais repartent de zéro. */
export const nouvelleApp = (): Express => createApp(auth, { verifierIA: async () => 'ok', photosDir: PHOTOS_DIR_TEST });

export async function creerCompte(
  roles: Role[],
  extra: Partial<{ nom: string; email: string; actif: boolean; doitChangerMotDePasse: boolean; motDePasse: string }> = {},
) {
  const { motDePasse, ...reste } = extra;
  return User.create({
    nom: `Compte ${roles.join('+')}`,
    email: `${roles.join('-')}-${Math.random().toString(36).slice(2, 8)}@irap.local`,
    motDePasseHache: motDePasse ? bcrypt.hashSync(motDePasse, 4) : HACHE,
    roles,
    actif: true,
    ...reste,
  });
}

/** Ouvre une session et renvoie la valeur du cookie, prête pour .set('Cookie', …). */
export async function ouvrirSession(app: Express, email: string, motDePasse = MOT_DE_PASSE): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, motDePasse });
  if (res.status !== 200) throw new Error(`Connexion refusée (${res.status}) pour ${email}`);
  const brut = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = (brut ?? []).find((c) => c.startsWith(`${NOM_COOKIE}=`));
  if (!cookie) throw new Error('Pas de cookie de session');
  return cookie.split(';')[0]!;
}

/** Crée un compte et ouvre sa session. */
export async function connecterAvec(app: Express, roles: Role[], extra: Parameters<typeof creerCompte>[1] = {}) {
  const compte = await creerCompte(roles, extra);
  return { compte, cookie: await ouvrirSession(app, compte.email, extra.motDePasse) };
}

export const TOUS_LES_ROLES: readonly Role[] = ROLES;
