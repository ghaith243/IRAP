import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { lireConfigAuth } from './configuration';
import { creerJeton, lireCookie, lireJeton, optionsCookie } from './jeton';

const auth = lireConfigAuth({ JWT_SECRET: 'secret-de-test-assez-long-pour-etre-accepte-123' });

describe('jeton', () => {
  it('contient sub et roles, et se relit', async () => {
    const jeton = await creerJeton(auth, { id: '665f1c2e9b1e8a0012345678', roles: ['collecteur', 'valideur'] });
    expect(await lireJeton(auth, jeton)).toEqual({ sub: '665f1c2e9b1e8a0012345678', roles: ['collecteur', 'valideur'], version: 0 });
  });

  it('porte la version du jeton de l’utilisateur', async () => {
    const jeton = await creerJeton(auth, { id: 'abc', roles: ['consultant'], versionJeton: 4 });
    expect((await lireJeton(auth, jeton))?.version).toBe(4);
  });

  it('un jeton d’avant US-102, sans version, vaut la version 0', async () => {
    const ancien = await new SignJWT({ roles: ['consultant'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('abc')
      .setExpirationTime('1h')
      .sign(auth.secret);
    expect((await lireJeton(auth, ancien))?.version).toBe(0);
  });

  it('est signé en HS256', async () => {
    const jeton = await creerJeton(auth, { id: 'abc', roles: ['consultant'] });
    const entete = JSON.parse(Buffer.from(jeton.split('.')[0]!, 'base64url').toString());
    expect(entete.alg).toBe('HS256');
  });

  it('refuse un jeton signé avec un autre secret', async () => {
    const autre = lireConfigAuth({ JWT_SECRET: 'un-tout-autre-secret-de-test-assez-long-456' });
    expect(await lireJeton(auth, await creerJeton(autre, { id: 'abc', roles: ['consultant'] }))).toBeNull();
  });

  it('refuse un jeton expiré', async () => {
    const jeton = await new SignJWT({ roles: ['consultant'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('abc')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(auth.secret);
    expect(await lireJeton(auth, jeton)).toBeNull();
  });

  it('refuse un autre algorithme (HS512) et un jeton non signé', async () => {
    const hs512 = await new SignJWT({ roles: ['consultant'] })
      .setProtectedHeader({ alg: 'HS512' })
      .setSubject('abc')
      .setExpirationTime('1h')
      .sign(auth.secret);
    expect(await lireJeton(auth, hs512)).toBeNull();
    const sansSignature = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"abc","roles":["administrateur"]}').toString('base64url')}.`;
    expect(await lireJeton(auth, sansSignature)).toBeNull();
  });

  it('refuse du texte quelconque', async () => {
    expect(await lireJeton(auth, 'pas-un-jeton')).toBeNull();
  });
});

describe('optionsCookie', () => {
  it('httpOnly, SameSite=Strict, Path=/api ; Secure selon COOKIE_SECURE', () => {
    expect(optionsCookie(auth)).toEqual({ httpOnly: true, sameSite: 'strict', path: '/api', secure: false });
    expect(optionsCookie({ ...auth, cookieSecure: true }).secure).toBe(true);
  });
});

describe('lireCookie', () => {
  it('trouve un cookie parmi plusieurs', () => {
    expect(lireCookie('a=1; irap_session=abc.def; b=2', 'irap_session')).toBe('abc.def');
  });

  it('renvoie undefined si le cookie manque ou si l’en-tête est absent', () => {
    expect(lireCookie('a=1', 'irap_session')).toBeUndefined();
    expect(lireCookie(undefined, 'irap_session')).toBeUndefined();
  });

  it('ne confond pas un nom qui finit pareil', () => {
    expect(lireCookie('xirap_session=pirate', 'irap_session')).toBeUndefined();
  });
});
