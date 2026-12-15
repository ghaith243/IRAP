/** Contrôle des corps de POST /users et PATCH /users/:id, et garde-fous sur les comptes administrateurs (US-102). */
import { ROLES, erreurMotDePasse, type Role } from '@irap/shared';

export type Champs = Record<string, string>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOM_MAX = 100;
const EMAIL_MAX = 254;

export interface DonneesCompte {
  nom?: string;
  email?: string;
  roles?: Role[];
  actif?: boolean;
  motDePasseTemporaire?: string;
}

const CHAMPS_CONNUS = ['nom', 'email', 'roles', 'actif', 'motDePasseTemporaire'] as const;

/**
 * Valide un corps de création (`complet` : tous les champs sauf actif sont obligatoires) ou de modification
 * (seuls les champs présents sont contrôlés). Tout champ inconnu est refusé : motDePasseHache, versionJeton…
 * ne se règlent jamais depuis l'extérieur.
 */
export function validerCompte(corps: unknown, complet: boolean): { donnees: DonneesCompte } | { champs: Champs } {
  if (typeof corps !== 'object' || corps === null || Array.isArray(corps)) return { champs: { corps: 'Un objet JSON est attendu' } };
  const c = corps as Record<string, unknown>;
  const champs: Champs = {};
  const donnees: DonneesCompte = {};

  for (const cle of Object.keys(c)) {
    if (!(CHAMPS_CONNUS as readonly string[]).includes(cle) || (complet && cle === 'actif')) champs[cle] = 'Champ non autorisé';
  }

  const present = (cle: string) => complet || c[cle] !== undefined;

  if (present('nom')) {
    const nom = typeof c.nom === 'string' ? c.nom.trim() : '';
    if (nom === '' || nom.length > NOM_MAX) champs.nom = `Le nom est obligatoire (${NOM_MAX} caractères au plus)`;
    else donnees.nom = nom;
  }
  if (present('email')) {
    const email = typeof c.email === 'string' ? c.email.trim().toLowerCase() : '';
    if (email === '' || email.length > EMAIL_MAX || !EMAIL.test(email)) champs.email = "L'email n'est pas valide";
    else donnees.email = email;
  }
  if (present('roles')) {
    const roles = c.roles;
    if (
      !Array.isArray(roles) ||
      roles.length === 0 ||
      !roles.every((r) => typeof r === 'string' && (ROLES as readonly string[]).includes(r))
    ) {
      champs.roles = `Au moins un rôle parmi : ${ROLES.join(', ')}`;
    } else {
      donnees.roles = [...new Set(roles as Role[])];
    }
  }
  if (c.actif !== undefined) {
    if (typeof c.actif !== 'boolean') champs.actif = 'Vrai ou faux attendu';
    else donnees.actif = c.actif;
  }
  if (present('motDePasseTemporaire')) {
    const refus = erreurMotDePasse(c.motDePasseTemporaire);
    if (refus) champs.motDePasseTemporaire = refus;
    else donnees.motDePasseTemporaire = c.motDePasseTemporaire as string;
  }

  if (!complet && Object.keys(champs).length === 0 && Object.keys(donnees).length === 0) {
    champs.corps = 'Aucun champ à modifier';
  }
  return Object.keys(champs).length > 0 ? { champs } : { donnees };
}

export interface CibleGardeFou {
  id: string;
  roles: readonly Role[];
  actif: boolean;
}

/**
 * Garde-fous des comptes administrateurs : renvoie le message du refus (409), ou null si la modification est permise.
 * - on ne se désactive pas soi-même et on ne retire pas son propre rôle administrateur ;
 * - le dernier administrateur actif ne peut être ni désactivé ni rétrogradé.
 */
export function refusGardeFou(
  appelantId: string,
  cible: CibleGardeFou,
  changement: { roles?: readonly Role[]; actif?: boolean },
  autresAdministrateursActifs: number,
): string | null {
  const roles = changement.roles ?? cible.roles;
  const actif = changement.actif ?? cible.actif;
  const resteAdministrateurActif = actif && roles.includes('administrateur');
  const etaitAdministrateurActif = cible.actif && cible.roles.includes('administrateur');

  if (cible.id === appelantId) {
    if (!actif) return 'Vous ne pouvez pas désactiver votre propre compte';
    if (!roles.includes('administrateur')) return 'Vous ne pouvez pas retirer votre propre rôle administrateur';
  }
  if (etaitAdministrateurActif && !resteAdministrateurActif && autresAdministrateursActifs === 0) {
    return 'Le dernier administrateur actif ne peut être ni désactivé ni rétrogradé';
  }
  return null;
}

/** Deux listes de rôles identiques, quel que soit l'ordre ? */
export function memesRoles(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((r) => b.includes(r));
}
