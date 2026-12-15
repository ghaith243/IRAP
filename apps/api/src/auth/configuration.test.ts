import { describe, expect, it } from 'vitest';
import { dureeEnSecondes, lireConfigAuth, verifierSecret } from './configuration';

const SECRET_OK = 'x'.repeat(40);

describe('verifierSecret', () => {
  it('accepte un secret de 32 caractères ou plus', () => {
    expect(verifierSecret('a'.repeat(32))).toBe('a'.repeat(32));
  });

  it('refuse un secret absent ou vide', () => {
    expect(() => verifierSecret(undefined)).toThrow(/manque/);
    expect(() => verifierSecret('   ')).toThrow(/manque/);
  });

  it('refuse un secret de moins de 32 caractères', () => {
    expect(() => verifierSecret('a'.repeat(31))).toThrow(/trop court/);
  });

  it("refuse la valeur d'exemple de .env.example, même assez longue", () => {
    expect(() => verifierSecret('remplacez-moi-' + 'a'.repeat(40))).toThrow(/exemple/);
  });

  it('ne recopie jamais le secret dans le message', () => {
    expect(() => verifierSecret('court-secret')).toThrow(expect.not.objectContaining({ message: expect.stringContaining('court-secret') }));
  });
});

describe('dureeEnSecondes', () => {
  it('convertit les unités s, m, h, d', () => {
    expect(dureeEnSecondes('45s')).toBe(45);
    expect(dureeEnSecondes('30m')).toBe(1800);
    expect(dureeEnSecondes('12h')).toBe(43200);
    expect(dureeEnSecondes('7d')).toBe(604800);
  });

  it('refuse un texte illisible ou nul', () => {
    expect(() => dureeEnSecondes('douze heures')).toThrow(/illisible/);
    expect(() => dureeEnSecondes('0h')).toThrow(/positive/);
  });
});

describe('lireConfigAuth', () => {
  it('prend 12 h, cookie non sécurisé et 10 essais par 15 min par défaut', () => {
    const c = lireConfigAuth({ JWT_SECRET: SECRET_OK });
    expect(c.dureeSecondes).toBe(12 * 3600);
    expect(c.cookieSecure).toBe(false);
    expect(c.limiteEssais).toBe(10);
    expect(c.fenetreMs).toBe(15 * 60 * 1000);
  });

  it('lit JWT_DUREE et COOKIE_SECURE', () => {
    const c = lireConfigAuth({ JWT_SECRET: SECRET_OK, JWT_DUREE: '2h', COOKIE_SECURE: 'true' });
    expect(c.dureeSecondes).toBe(7200);
    expect(c.cookieSecure).toBe(true);
  });

  it('refuse de démarrer sans secret valide', () => {
    expect(() => lireConfigAuth({})).toThrow(/JWT_SECRET/);
  });
});
