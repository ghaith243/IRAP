/** Contrôle d'un accident, saisi ou importé, sans base de données (US-401, US-402). */
import { GRAVITES, LIBELLES_GRAVITE, LIBELLES_USAGER, USAGERS, type ColonneAccident, type Gravite, type Usager } from '@irap/shared';
import { normaliser } from './csv';

export interface RouteConnue {
  id: string;
  nom: string;
  pkDebut: number;
  pkFin: number;
}

export interface AccidentValide {
  route: string;
  /** « 2026-12-20 ». */
  date: string;
  pk: number;
  gravite: Gravite;
  usager: Usager;
}

export type ChampsFautifs = Partial<Record<ColonneAccident, string>>;

/** « 2026-12-20 » ou « 20/12/2026 » → « 2026-12-20 » ; null si ce jour n'existe pas. */
export function lireDate(texte: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte);
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texte);
  const [a, m, j] = iso ? [iso[1]!, iso[2]!, iso[3]!] : fr ? [fr[3]!, fr[2]!, fr[1]!] : [];
  if (!a || !m || !j) return null;
  const jour = `${a}-${m.padStart(2, '0')}-${j.padStart(2, '0')}`;
  const d = new Date(`${jour}T00:00:00Z`);
  // Le 31/02 deviendrait le 3 mars : on le refuse.
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(jour) ? jour : null;
}

/** Accepte le code (« blessure_grave ») ou le libellé (« Blessure grave »). */
function lireValeur<T extends string>(texte: string, codes: readonly T[], libelles: Record<T, string>): T | undefined {
  const t = normaliser(texte).replace(/_/g, ' ');
  return codes.find((c) => t === c.replace(/_/g, ' ') || t === normaliser(libelles[c]));
}

const nombreFr = (n: number) => String(n).replace('.', ',');
const aujourdhuiTunis = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
export const ANNEE_MIN = 1990;

/** `route` : celle que désigne la ligne ou le formulaire, undefined si elle n'existe pas. */
export function controlerAccident(
  v: Record<ColonneAccident, string>,
  route: RouteConnue | undefined,
  aujourdhui = aujourdhuiTunis(),
): { accident: AccidentValide } | { champs: ChampsFautifs } {
  const champs: ChampsFautifs = {};

  const date = lireDate(v.date);
  if (v.date === '') champs.date = 'la date manque';
  else if (!date) champs.date = `date « ${v.date} » invalide (attendu : 20/12/2026 ou 2026-12-20)`;
  else if (date > aujourdhui) champs.date = 'la date est dans le futur';
  else if (Number(date.slice(0, 4)) < ANNEE_MIN) champs.date = `la date est avant ${ANNEE_MIN}`;

  if (!route) champs.route = v.route === '' ? 'la route manque' : `route « ${v.route} » inconnue`;

  const pk = /^\d+([.,]\d+)?$/.test(v.pk) ? Math.round(Number(v.pk.replace(',', '.')) * 1000) / 1000 : null;
  if (v.pk === '') champs.pk = 'le PK manque';
  else if (pk === null) champs.pk = `PK « ${v.pk} » illisible (attendu : 12,4)`;
  else if (route && (pk < route.pkDebut || pk > route.pkFin)) {
    champs.pk = `PK ${nombreFr(pk)} hors de la route (de ${nombreFr(route.pkDebut)} à ${nombreFr(route.pkFin)})`;
  }

  const gravite = lireValeur(v.gravite, GRAVITES, LIBELLES_GRAVITE);
  if (!gravite) champs.gravite = v.gravite === '' ? 'la gravité manque' : `gravité « ${v.gravite} » inconnue (${GRAVITES.join(', ')})`;
  const usager = lireValeur(v.usager, USAGERS, LIBELLES_USAGER);
  if (!usager) champs.usager = v.usager === '' ? "l'usager manque" : `usager « ${v.usager} » inconnu (${USAGERS.join(', ')})`;

  if (Object.keys(champs).length > 0) return { champs };
  return { accident: { route: route!.id, date: date!, pk: pk!, gravite: gravite!, usager: usager! } };
}

/** Deux accidents de même date, route, PK et gravité sont un doublon (US-402). */
export const cleDoublon = (a: Pick<AccidentValide, 'route' | 'date' | 'pk' | 'gravite'>) => `${a.route}|${a.date}|${a.pk}|${a.gravite}`;

/** Retrouve une route par son nom exact, sinon sans tenir compte des accents et des majuscules. */
export function chercherRoute(routes: readonly RouteConnue[]): (nom: string) => RouteConnue | undefined {
  const exactes = new Map(routes.map((r) => [r.nom, r]));
  const proches = new Map<string, RouteConnue | undefined>();
  // Deux routes dont les noms ne diffèrent que par un accent : on ne devine pas.
  for (const r of routes) proches.set(normaliser(r.nom), proches.has(normaliser(r.nom)) ? undefined : r);
  return (nom) => exactes.get(nom) ?? proches.get(normaliser(nom));
}
