/**
 * Les écrans de l'application et les rôles qui y ont droit : le SEUL endroit où cela se règle (US-102).
 * Le menu (App.tsx) et la protection de chaque page (auth/RouteRole.tsx) lisent ce tableau.
 * N'y mettre que les écrans qui existent ; une story qui ajoute un écran ajoute sa ligne ici.
 *
 * Règle d'accès (docs/acces.md) : chaque écran est réservé aux rôles qui en ont besoin ; l'administrateur
 * gère mais n'a pas les droits des autres rôles, sauf si on lui donne aussi ces rôles.
 */
import type { Role } from '@irap/shared';

export interface ElementMenu {
  chemin: string;
  libelle: string;
  /**
   * Rôles autorisés (un seul suffit). Absent : tout utilisateur connecté. `publique` : même sans connexion.
   */
  roles?: readonly Role[];
  publique?: boolean;
  /** Écran sans entrée dans le menu (on y arrive autrement). */
  horsMenu?: boolean;
  /** « / » : le lien n'est actif que sur la page exacte. */
  exact?: boolean;
}

export const ELEMENTS_MENU: readonly ElementMenu[] = [
  { chemin: '/', libelle: 'Accueil', exact: true },
  // Couvre aussi /collecte/:id et /collecte/:id/photos (« Mes photos »). Collecteur seulement : un administrateur
  // sans ce rôle ne voit pas l'entrée et reçoit « Accès refusé » (docs/acces.md).
  { chemin: '/collecte', libelle: 'Collecte', roles: ['collecteur'] },
  // Couvre aussi /photos/:id (carte et visionneuse d'une campagne, US-111).
  { chemin: '/photos', libelle: 'Photos', roles: ['valideur', 'consultant'] },
  // Couvre aussi /etoiles/:id (carte des étoiles d'une campagne, US-303).
  { chemin: '/etoiles', libelle: 'Étoiles', roles: ['consultant'] },
  // Sections d'analyse et accidents par période (US-405).
  { chemin: '/risque', libelle: 'Risque', roles: ['consultant'] },
  // Couvre aussi /validation/:id (photo et 8 attributs d'un segment, US-206).
  { chemin: '/validation', libelle: 'Validation', roles: ['valideur'] },
  // Images d'entraînement de l'IA (IA-201) : le valideur annote, l'administrateur suit l'avancement et exporte.
  { chemin: '/annotation', libelle: 'Annotation', roles: ['valideur', 'administrateur'] },
  { chemin: '/admin/comptes', libelle: 'Comptes', roles: ['administrateur'] },
  // Couvre aussi /admin/routes/nouvelle et /admin/routes/:id.
  { chemin: '/admin/routes', libelle: 'Routes', roles: ['administrateur'] },
  // Couvre aussi /admin/campagnes/nouvelle et /admin/campagnes/:id.
  { chemin: '/admin/campagnes', libelle: 'Campagnes', roles: ['administrateur'] },
  // Saisie et import CSV (US-401, US-402).
  { chemin: '/admin/accidents', libelle: 'Accidents', roles: ['administrateur'] },
  // Facteurs, bandes d'étoiles et seuils (US-306).
  { chemin: '/admin/parametres', libelle: 'Paramètres', roles: ['administrateur'] },
  { chemin: '/test-pwa', libelle: 'Test PWA', publique: true },
  { chemin: '/mot-de-passe', libelle: 'Mot de passe', horsMenu: true },
];

const trouver = (chemin: string) => ELEMENTS_MENU.find((e) => e.chemin === chemin);

/** Rôles exigés par un écran : undefined = tout utilisateur connecté. Lève une erreur si l'écran n'est pas dans le tableau. */
export function rolesRequis(chemin: string): readonly Role[] | undefined {
  const element = trouver(chemin);
  if (!element) throw new Error(`Écran « ${chemin} » absent de menu.ts : ajoutez-le avec ses rôles`);
  return element.roles;
}

/** `roles` : ceux de l'utilisateur connecté, ou null si personne n'est connecté. */
export function peutAcceder(element: ElementMenu, roles: readonly Role[] | null): boolean {
  if (element.publique) return true;
  if (roles === null) return false;
  return element.roles === undefined || element.roles.some((r) => roles.includes(r));
}

/**
 * Vrai si cet utilisateur a le droit d'ouvrir cette adresse. /photos/abc suit la règle de /photos (l'écran le plus précis
 * du tableau) ; une adresse inconnue est refusée.
 */
export function peutOuvrir(pathname: string, roles: readonly Role[] | null): boolean {
  const element = ELEMENTS_MENU.filter((e) => e.chemin === pathname || (!e.exact && pathname.startsWith(`${e.chemin}/`))).sort(
    (a, b) => b.chemin.length - a.chemin.length,
  )[0];
  return element !== undefined && peutAcceder(element, roles);
}

/** Les entrées du menu pour cet utilisateur (ou pour un visiteur, avec null). */
export function elementsVisibles(roles: readonly Role[] | null): ElementMenu[] {
  return ELEMENTS_MENU.filter((e) => !e.horsMenu && peutAcceder(e, roles));
}

/**
 * Page d'arrivée après la connexion : tout compte qui a le rôle collecteur → /collecte (même s'il est aussi
 * administrateur : il est là pour collecter) ; sinon administrateur → comptes ; valideur ou consultant → photos ;
 * sinon l'accueil.
 */
export function pageAccueilPour(roles: readonly Role[]): string {
  const collecte = trouver('/collecte');
  if (collecte && peutAcceder(collecte, roles)) return '/collecte';
  if (roles.includes('administrateur')) return '/admin/comptes';
  const photos = trouver('/photos');
  if (photos && peutAcceder(photos, roles)) return '/photos';
  return '/';
}
