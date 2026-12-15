import { describe, expect, it } from 'vitest';
import { memesRoles, refusGardeFou, validerCompte } from './validation';

describe('validerCompte (création)', () => {
  const bon = { nom: ' Sami Ben Ali ', email: ' Sami@IRAP.local ', roles: ['collecteur', 'collecteur'], motDePasseTemporaire: 'temporaire-1' };

  it('nettoie le nom, met l’email en minuscules et dédoublonne les rôles', () => {
    expect(validerCompte(bon, true)).toEqual({
      donnees: { nom: 'Sami Ben Ali', email: 'sami@irap.local', roles: ['collecteur'], motDePasseTemporaire: 'temporaire-1' },
    });
  });

  it.each([
    ['nom', { ...bon, nom: '  ' }],
    ['email', { ...bon, email: 'pas-un-email' }],
    ['roles', { ...bon, roles: [] }],
    ['roles', { ...bon, roles: ['chef'] }],
    ['roles', { ...bon, roles: 'collecteur' }],
    ['motDePasseTemporaire', { ...bon, motDePasseTemporaire: 'court' }],
    ['motDePasseTemporaire', { ...bon, motDePasseTemporaire: 'x'.repeat(73) }],
    ['motDePasseTemporaire', { ...bon, motDePasseTemporaire: 'é'.repeat(40) }], // 80 octets
    ['actif', { ...bon, actif: true }],
    ['motDePasseHache', { ...bon, motDePasseHache: '$2a$10$x' }],
    ['versionJeton', { ...bon, versionJeton: 99 }],
    ['doitChangerMotDePasse', { ...bon, doitChangerMotDePasse: false }],
  ])('refuse un corps fautif sur « %s »', (champ, corps) => {
    const r = validerCompte(corps, true);
    expect('champs' in r && champ in r.champs).toBe(true);
  });

  it('accepte 8 et 72 caractères, refuse 7 et 73', () => {
    const avec = (n: number) => validerCompte({ ...bon, motDePasseTemporaire: 'a'.repeat(n) }, true);
    expect('donnees' in avec(8)).toBe(true);
    expect('donnees' in avec(72)).toBe(true);
    expect('champs' in avec(7)).toBe(true);
    expect('champs' in avec(73)).toBe(true);
  });

  it('refuse autre chose qu’un objet', () => {
    for (const corps of [null, undefined, 'x', 12, []]) expect('champs' in validerCompte(corps, true)).toBe(true);
  });
});

describe('validerCompte (modification)', () => {
  it('ne contrôle que les champs présents', () => {
    expect(validerCompte({ actif: false }, false)).toEqual({ donnees: { actif: false } });
    expect(validerCompte({ roles: ['valideur'] }, false)).toEqual({ donnees: { roles: ['valideur'] } });
  });

  it('refuse un corps sans aucun champ', () => {
    expect('champs' in validerCompte({}, false)).toBe(true);
  });

  it('refuse un champ présent mais fautif', () => {
    expect('champs' in validerCompte({ email: 'x' }, false)).toBe(true);
    expect('champs' in validerCompte({ roles: [] }, false)).toBe(true);
    expect('champs' in validerCompte({ actif: 'oui' }, false)).toBe(true);
  });
});

describe('refusGardeFou', () => {
  const admin = { id: 'a', roles: ['administrateur'] as const, actif: true };
  const autre = { id: 'b', roles: ['administrateur'] as const, actif: true };

  it('refuse qu’on se désactive soi-même', () => {
    expect(refusGardeFou('a', admin, { actif: false }, 3)).toMatch(/propre compte/);
  });

  it('refuse qu’on retire son propre rôle administrateur, même s’il reste d’autres administrateurs', () => {
    expect(refusGardeFou('a', admin, { roles: ['collecteur'] }, 3)).toMatch(/propre rôle administrateur/);
  });

  it('permet à un administrateur de se donner un rôle en plus', () => {
    expect(refusGardeFou('a', admin, { roles: ['administrateur', 'collecteur'] }, 0)).toBeNull();
  });

  it('permet de désactiver ou rétrograder un autre administrateur s’il en reste un', () => {
    expect(refusGardeFou('a', autre, { actif: false }, 1)).toBeNull();
    expect(refusGardeFou('a', autre, { roles: ['consultant'] }, 1)).toBeNull();
  });

  it('refuse de désactiver ou rétrograder le dernier administrateur actif', () => {
    expect(refusGardeFou('a', autre, { actif: false }, 0)).toMatch(/dernier administrateur/);
    expect(refusGardeFou('a', autre, { roles: ['consultant'] }, 0)).toMatch(/dernier administrateur/);
  });

  it('ne gêne pas les comptes qui ne sont pas des administrateurs actifs', () => {
    const collecteur = { id: 'c', roles: ['collecteur'] as const, actif: true };
    expect(refusGardeFou('a', collecteur, { actif: false }, 0)).toBeNull();
    const ancienAdmin = { id: 'd', roles: ['administrateur'] as const, actif: false };
    expect(refusGardeFou('a', ancienAdmin, { roles: ['consultant'] }, 0)).toBeNull();
  });

  it('ne refuse rien quand le changement ne touche ni l’activité ni les rôles', () => {
    expect(refusGardeFou('a', admin, {}, 0)).toBeNull();
    expect(refusGardeFou('a', autre, {}, 0)).toBeNull();
  });
});

describe('memesRoles', () => {
  it('ignore l’ordre', () => {
    expect(memesRoles(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(memesRoles(['a'], ['a', 'b'])).toBe(false);
    expect(memesRoles(['a', 'b'], ['a', 'c'])).toBe(false);
  });
});
