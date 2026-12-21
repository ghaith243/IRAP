/**
 * Jeu fictif d'accidents et de TMJA (US-412), pour tester la cartographie du risque sans les données de l'ONSR.
 * Génération reproductible : la même graine donne toujours le même fichier. Rien ici ne touche à la base.
 */
import { COLONNES_ACCIDENTS, type Gravite, type Usager } from '@irap/shared';

/** Générateur pseudo-aléatoire « mulberry32 » : déterministe, pour que le jeu soit reproductible. */
export function aleatoire(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface OptionsJeuFictif {
  route: { nom: string; pkDebut: number; pkFin: number };
  /** Lignes valides, hors erreurs volontaires (environ 300 d'après le backlog). */
  nombre?: number;
  anneeDebut?: number;
  anneeFin?: number;
  graine?: number;
}

export interface AccidentFictif {
  date: string;
  pk: number;
  gravite: Gravite;
  usager: Usager;
}

/** Erreurs volontaires, une par motif que le contrôle d'import doit signaler (US-402). */
export const ERREURS_VOLONTAIRES = [
  'date impossible',
  'date absente',
  'route inconnue',
  'PK hors de la route',
  'PK qui n’est pas un nombre',
  'gravité inconnue',
  'usager absent',
  'doublon d’une ligne du fichier',
] as const;

const tirer = <T>(r: () => number, valeurs: readonly (readonly [T, number])[]): T => {
  const total = valeurs.reduce((n, [, p]) => n + p, 0);
  let x = r() * total;
  for (const [v, p] of valeurs) {
    x -= p;
    if (x < 0) return v;
  }
  return valeurs.at(-1)![0];
};

// Environ 1 accident sur 5 mortel ou grave : avec 300 accidents sur 25 km et 5 ans, les sections se répartissent
// sur les 5 niveaux avec les bornes provisoires (US-407), au lieu d'être presque toutes noires.
const GRAVITES: readonly (readonly [Gravite, number])[] = [
  ['deces', 0.05],
  ['blessure_grave', 0.15],
  ['blessure_legere', 0.8],
];
const USAGERS: readonly (readonly [Usager, number])[] = [
  ['vehicule', 0.55],
  ['motocycliste', 0.2],
  ['pieton', 0.18],
  ['cycliste', 0.07],
];

const versDateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const versPkFr = (pk: number) => String(pk).replace('.', ',');

/**
 * Accidents valides : un fond réparti sur toute la route, plus quelques « points noirs » où ils se concentrent,
 * pour que la carte du risque montre des niveaux différents. Jamais deux fois la même date, PK et gravité.
 */
export function genererAccidents(o: OptionsJeuFictif): AccidentFictif[] {
  const { route, nombre = 300, anneeDebut = 2017, anneeFin = 2021, graine = 941 } = o;
  const r = aleatoire(graine);
  const longueur = route.pkFin - route.pkDebut;
  const pointsNoirs = Array.from({ length: Math.max(1, Math.round(longueur / 6)) }, () => route.pkDebut + r() * longueur);
  const debut = Date.UTC(anneeDebut, 0, 1);
  const jours = Math.round((Date.UTC(anneeFin, 11, 31) - debut) / 86_400_000) + 1;
  const vus = new Set<string>();
  const accidents: AccidentFictif[] = [];
  while (accidents.length < nombre) {
    // 45 % autour d'un point noir (à ± 400 m), le reste n'importe où sur la route.
    const centre = r() < 0.45 ? pointsNoirs[Math.floor(r() * pointsNoirs.length)]! + (r() - 0.5) * 0.8 : route.pkDebut + r() * longueur;
    const pk = Math.round(Math.min(route.pkFin, Math.max(route.pkDebut, centre)) * 1000) / 1000;
    const date = new Date(debut + Math.floor(r() * jours) * 86_400_000).toISOString().slice(0, 10);
    const gravite = tirer(r, GRAVITES);
    const cle = `${date}|${pk}|${gravite}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    accidents.push({ date, pk, gravite, usager: tirer(r, USAGERS) });
  }
  return accidents.sort((a, b) => a.date.localeCompare(b.date) || a.pk - b.pk);
}

/** Le fichier CSV complet : en-tête, lignes valides, puis les erreurs volontaires (une par motif). */
export function csvJeuFictif(o: OptionsJeuFictif): { csv: string; valides: number; erreurs: number } {
  const accidents = genererAccidents(o);
  const nom = o.route.nom;
  const ligne = (a: { date: string; route: string; pk: string; gravite: string; usager: string }) => COLONNES_ACCIDENTS.map((c) => a[c]).join(';');
  const valides = accidents.map((a) => ligne({ date: versDateFr(a.date), route: nom, pk: versPkFr(a.pk), gravite: a.gravite, usager: a.usager }));
  const milieu = versPkFr(Math.round(((o.route.pkDebut + o.route.pkFin) / 2) * 1000) / 1000);
  const erreurs = [
    ligne({ date: '31/02/2019', route: nom, pk: milieu, gravite: 'deces', usager: 'pieton' }),
    ligne({ date: '', route: nom, pk: milieu, gravite: 'blessure_grave', usager: 'vehicule' }),
    ligne({ date: '12/05/2018', route: 'ROUTE INCONNUE', pk: '1', gravite: 'blessure_legere', usager: 'vehicule' }),
    ligne({ date: '03/03/2020', route: nom, pk: versPkFr(o.route.pkFin + 5), gravite: 'blessure_grave', usager: 'motocycliste' }),
    ligne({ date: '14/07/2017', route: nom, pk: 'PK douze', gravite: 'deces', usager: 'vehicule' }),
    ligne({ date: '21/09/2021', route: nom, pk: milieu, gravite: 'grave', usager: 'cycliste' }),
    ligne({ date: '08/11/2019', route: nom, pk: milieu, gravite: 'blessure_legere', usager: '' }),
    valides[0]!,
  ];
  return { csv: [COLONNES_ACCIDENTS.join(';'), ...valides, ...erreurs].join('\n') + '\n', valides: valides.length, erreurs: erreurs.length };
}

/** TMJA fictifs : un pour toute la route en début et en fin de période, et une portion plus chargée près d'une ville. */
export function genererTrafic(o: OptionsJeuFictif): { tmja: number; annee: number; pkDebut: number | null; pkFin: number | null }[] {
  const { route, anneeDebut = 2017, anneeFin = 2021, graine = 941 } = o;
  const r = aleatoire(graine + 1);
  const base = 4000 + Math.round(r() * 30) * 100;
  const longueur = route.pkFin - route.pkDebut;
  const debutPortion = Math.round((route.pkDebut + longueur * 0.6) * 1000) / 1000;
  return [
    { tmja: base, annee: anneeDebut, pkDebut: null, pkFin: null },
    { tmja: Math.round(base * 1.12), annee: anneeFin, pkDebut: null, pkFin: null },
    { tmja: Math.round(base * 1.8), annee: anneeFin, pkDebut: debutPortion, pkFin: route.pkFin },
  ];
}
