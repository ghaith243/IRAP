/**
 * Sections d'analyse du risque : découpage d'une route d'après ses PK, rattachement des accidents (F4.4, US-404),
 * période et F&SI (F4.5, US-405), densité et risque rapporté au trafic (F4.6, US-406), niveaux de risque (F4.7, US-407),
 * classement des sections et statistiques d'accidents (F4.9, US-409), croisement accidents × étoiles (F4.10, US-410).
 */
import { GRAVITES, USAGERS, type Gravite, type LigneGeoJSON, type Usager } from './domaine';
import { tmjaRetenu } from './trafic';

/** Bornes du paramètre risque.longueur_section_km : plus court, une section n'a presque jamais d'accident ; plus long, on ne voit plus où ils sont. */
export const LONGUEUR_SECTION_MIN_KM = 0.1;
export const LONGUEUR_SECTION_MAX_KM = 10;

export interface SectionAnalyse {
  /** 1, 2, 3… dans le sens des PK croissants. */
  numero: number;
  pkDebut: number;
  pkFin: number;
  /** Vraie longueur : la dernière section peut être plus courte (US-404). */
  longueurKm: number;
}

const auMetre = (x: number) => Math.round(x * 1000) / 1000;

/** Coupe [pkDebut, pkFin] tous les `longueurKm` ; la dernière section garde la longueur qui reste. */
export function decouperSections(route: { pkDebut: number; pkFin: number }, longueurKm: number): SectionAnalyse[] {
  if (!(longueurKm > 0) || !(route.pkFin > route.pkDebut)) return [];
  const sections: SectionAnalyse[] = [];
  for (let numero = 1, debut = route.pkDebut; auMetre(debut) < auMetre(route.pkFin); numero++) {
    const fin = Math.min(auMetre(route.pkDebut + numero * longueurKm), route.pkFin);
    sections.push({ numero, pkDebut: auMetre(debut), pkFin: auMetre(fin), longueurKm: auMetre(fin - debut) });
    debut = fin;
  }
  return sections;
}

/** Index (0, 1, 2…) de la section qui contient le PK ; le PK de fin de la route va dans la dernière ; null hors de la route. */
export function indexSection(sections: readonly SectionAnalyse[], pk: number): number | null {
  if (sections.length === 0) return null;
  const derniere = sections[sections.length - 1]!;
  if (pk < sections[0]!.pkDebut || pk > derniere.pkFin) return null;
  const i = sections.findIndex((s) => pk < s.pkFin);
  return i === -1 ? sections.length - 1 : i;
}

/** Une section avec ses accidents de la période (GET /routes/:id/sections). */
export interface SectionAvecAccidents extends SectionAnalyse {
  /** fsi : décès et blessures graves (F&SI) ; fi : décès seuls (FI), comme dans le rapport de l'ONSR. */
  accidents: Record<Gravite, number> & { total: number; fsi: number; fi: number };
}

/** En dessous, un seul accident de plus peut changer le niveau d'une section (cahier des charges §3.4). */
export const PERIODE_CONSEILLEE_ANS = 3;
export const ANNEE_ACCIDENT_MIN = 1990;

export interface Periode {
  debut: number;
  fin: number;
  /** fin − début + 1 : les deux années comptent en entier. */
  nbAnnees: number;
}

/** Contrôle les années de début et de fin d'une période d'analyse (années entières, début ≤ fin). */
export function lirePeriode(debut: unknown, fin: unknown, anneeCourante = new Date().getFullYear()): { periode: Periode } | { champs: Record<string, string> } {
  const lire = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d{4}\s*$/.test(v) ? Number(v) : NaN);
  const d = lire(debut);
  const f = lire(fin);
  const champs: Record<string, string> = {};
  const hors = (a: number) => !Number.isInteger(a) || a < ANNEE_ACCIDENT_MIN || a > anneeCourante;
  if (hors(d)) champs.debut = `Une année de ${ANNEE_ACCIDENT_MIN} à ${anneeCourante} est attendue`;
  if (hors(f)) champs.fin = `Une année de ${ANNEE_ACCIDENT_MIN} à ${anneeCourante} est attendue`;
  else if (!hors(d) && f < d) champs.fin = 'L’année de fin doit être égale ou postérieure à l’année de début';
  return Object.keys(champs).length > 0 ? { champs } : { periode: { debut: d, fin: f, nbAnnees: f - d + 1 } };
}

/** Avertissement à afficher pour une période trop courte, sinon null. */
export function avertissementPeriode(periode: Periode | null): string | null {
  if (!periode || periode.nbAnnees >= PERIODE_CONSEILLEE_ANS) return null;
  return `La période ne couvre que ${periode.nbAnnees} an${periode.nbAnnees > 1 ? 's' : ''} : au moins ${PERIODE_CONSEILLEE_ANS} ans sont conseillés, car un seul accident de plus peut changer le niveau d'une section.`;
}

export interface SectionsRoute {
  route: { id: string; nom: string; pkDebut: number; pkFin: number };
  /** Paramètre risque.longueur_section_km au moment de la lecture. */
  longueurKm: number;
  /** Période demandée, ou par défaut de la première à la dernière année d'accident ; null s'il n'y a aucun accident. */
  periode: Periode | null;
  /** Première et dernière années des accidents de la route, toutes périodes confondues. */
  anneesAccidents: { min: number; max: number } | null;
  avertissement: string | null;
  sections: SectionCarte[];
  /** Bornes des niveaux utilisées (paramètres niveaux.densite et niveaux.risque_trafic). */
  bornes: { densite: number[]; risqueTrafic: number[] };
  /** Campagne dont les étoiles servent au croisement (US-410) : la plus récente de la route qui a des étoiles calculées. */
  campagneEtoiles: { id: string; date: string; sens: string } | null;
  /** Accidents de la période par année, gravité et catégorie d'usager (US-409). */
  statistiques: StatistiquesAccidents;
  /** Données du jeu fictif utilisées (US-412) : à signaler partout où elles servent. */
  fictif: { accidents: number; trafic: boolean };
  /** Sections sans TMJA utilisable : elles n'ont que la densité (F4.6). */
  sansTmja: number;
  /** Accidents dont le PK sort de la route (ne devrait pas arriver : la route ne peut pas être raccourcie). */
  horsRoute: number;
}

/** Compte les accidents de chaque section d'après leur PK. */
export function rattacherAccidents(
  sections: readonly SectionAnalyse[],
  accidents: readonly { pk: number; gravite: Gravite }[],
): { sections: SectionAvecAccidents[]; horsRoute: number } {
  const resultat = sections.map((s) => ({ ...s, accidents: { total: 0, fsi: 0, fi: 0, deces: 0, blessure_grave: 0, blessure_legere: 0 } }));
  let horsRoute = 0;
  for (const a of accidents) {
    const i = indexSection(sections, a.pk);
    if (i === null) {
      horsRoute++;
      continue;
    }
    resultat[i]!.accidents.total++;
    const compte = resultat[i]!.accidents;
    compte[a.gravite]++;
    if (a.gravite === 'deces' || a.gravite === 'blessure_grave') compte.fsi++;
    if (a.gravite === 'deces') compte.fi++;
  }
  return { sections: resultat, horsRoute };
}

/** Densité d'accidents (§3.4) : F&SI ÷ (longueur en km × nombre d'années), en accidents par km et par an. */
export function densiteAccidents(fsi: number, longueurKm: number, nbAnnees: number): number {
  return fsi / (longueurKm * nbAnnees);
}

/** Risque rapporté au trafic (§3.4) : F&SI ÷ (TMJA × 365 × longueur en km × nombre d'années) × 1 000 000, par million de km parcourus. */
export function risqueRapporteAuTrafic(fsi: number, tmja: number, longueurKm: number, nbAnnees: number): number {
  return (fsi / (tmja * 365 * longueurKm * nbAnnees)) * 1_000_000;
}

/** Une section avec ses mesures de risque ; null quand la mesure ne se calcule pas (pas de période, pas de TMJA). */
export interface SectionRisque extends SectionAvecAccidents {
  densite: number | null;
  risqueTrafic: number | null;
  /** TMJA retenu pour la section et la période (tmjaRetenu) ; portion : mesure d'une portion, pas de toute la route. */
  tmja: { valeur: number; annee: number; portion: boolean } | null;
  /** Les mêmes mesures, calculées sur les FI (décès seuls) au lieu des F&SI (US-408). */
  fi: { densite: number | null; risqueTrafic: number | null };
}

/** Ajoute à chaque section sa densité et, si un TMJA est connu, son risque rapporté au trafic. */
export function mesurerRisque(
  sections: readonly SectionAvecAccidents[],
  periode: Periode | null,
  trafic: readonly { tmja: number; annee: number; pkDebut: number | null; pkFin: number | null }[],
): SectionRisque[] {
  return sections.map((s) => {
    const mesure = periode ? tmjaRetenu(trafic, s, periode) : null;
    const tmja = mesure ? { valeur: mesure.tmja, annee: mesure.annee, portion: mesure.pkDebut !== null } : null;
    return {
      ...s,
      tmja,
      densite: periode ? densiteAccidents(s.accidents.fsi, s.longueurKm, periode.nbAnnees) : null,
      risqueTrafic: periode && tmja ? risqueRapporteAuTrafic(s.accidents.fsi, tmja.valeur, s.longueurKm, periode.nbAnnees) : null,
      fi: {
        densite: periode ? densiteAccidents(s.accidents.fi, s.longueurKm, periode.nbAnnees) : null,
        risqueTrafic: periode && tmja ? risqueRapporteAuTrafic(s.accidents.fi, tmja.valeur, s.longueurKm, periode.nbAnnees) : null,
      },
    };
  });
}

/** Niveaux de risque (F4.7, US-407), du plus faible au plus élevé, avec les couleurs du rapport de l'ONSR. */
export const NIVEAUX_RISQUE = [
  { niveau: 1, nom: 'vert', libelle: 'Faible', couleur: '#1e7a3c' },
  { niveau: 2, nom: 'jaune', libelle: 'Faible à modéré', couleur: '#f2c200' },
  { niveau: 3, nom: 'orange', libelle: 'Modéré', couleur: '#e67e22' },
  { niveau: 4, nom: 'rouge', libelle: 'Modéré à élevé', couleur: '#c0392b' },
  { niveau: 5, nom: 'noir', libelle: 'Élevé', couleur: '#1b1b1b' },
] as const;
export type NiveauRisque = (typeof NIVEAUX_RISQUE)[number]['niveau'];

/** Premier des 5 intervalles qui contient la valeur (conception) : valeur < 1re borne → 1 (vert) … ≥ 4e borne → 5 (noir). */
export function niveauRisque(bornes: readonly number[], valeur: number | null): NiveauRisque | null {
  if (valeur === null) return null;
  const i = bornes.findIndex((b) => valeur < b);
  return ((i === -1 ? bornes.length : i) + 1) as NiveauRisque;
}

export interface NiveauxSection {
  densite: NiveauRisque | null;
  risqueTrafic: NiveauRisque | null;
}

export type SectionClassee = SectionRisque & {
  niveaux: NiveauxSection;
  /** Niveaux des mesures sur les FI, avec les mêmes bornes que pour les F&SI. */
  niveauxFi: NiveauxSection;
};

/** Une section prête pour la carte du risque (US-408) : sa portion du tracé, null si le tracé ne la couvre pas. */
export type SectionCarte = SectionClassee & { geometrie: LigneGeoJSON | null; etoiles: EtoilesSection };

/** Ajoute à chaque section son niveau pour la densité et pour le risque rapporté au trafic (null si la mesure manque). */
export function classerSections<S extends Pick<SectionRisque, 'densite' | 'risqueTrafic'> & Partial<Pick<SectionRisque, 'fi'>>>(
  sections: readonly S[],
  bornes: { densite: readonly number[]; risqueTrafic: readonly number[] },
): (S & { niveaux: NiveauxSection; niveauxFi: NiveauxSection })[] {
  const classer = (m: { densite: number | null; risqueTrafic: number | null } | undefined): NiveauxSection => ({
    densite: niveauRisque(bornes.densite, m?.densite ?? null),
    risqueTrafic: niveauRisque(bornes.risqueTrafic, m?.risqueTrafic ?? null),
  });
  return sections.map((s) => ({ ...s, niveaux: classer(s), niveauxFi: classer(s.fi) }));
}

export type MesureRisque = 'densite' | 'risqueTrafic';
export type GraviteRisque = 'fsi' | 'fi';

/** Valeur d'une mesure de la section, sur les F&SI ou sur les FI ; null si elle ne se calcule pas. */
export const valeurMesure = (s: Pick<SectionRisque, 'densite' | 'risqueTrafic' | 'fi'>, mesure: MesureRisque, gravite: GraviteRisque): number | null =>
  gravite === 'fsi' ? s[mesure] : s.fi[mesure];

/**
 * Les sections les plus risquées selon la mesure choisie (US-409), de la plus risquée à la moins risquée.
 * Une section sans valeur (pas de TMJA) ou sans accident de cette gravité n'est pas classée ; à égalité, la plus longue
 * série d'accidents d'abord, puis l'ordre des PK.
 */
export function plusRisquees<S extends Pick<SectionRisque, 'numero' | 'densite' | 'risqueTrafic' | 'fi' | 'accidents'>>(
  sections: readonly S[],
  mesure: MesureRisque,
  gravite: GraviteRisque,
  nombre = 10,
): S[] {
  return sections
    .filter((s) => (valeurMesure(s, mesure, gravite) ?? 0) > 0)
    .sort((a, b) => valeurMesure(b, mesure, gravite)! - valeurMesure(a, mesure, gravite)! || b.accidents[gravite] - a.accidents[gravite] || a.numero - b.numero)
    .slice(0, nombre);
}

export interface StatistiquesAccidents {
  parAnnee: { annee: number; total: number; fsi: number; fi: number }[];
  parGravite: Record<Gravite, number>;
  parUsager: Record<Usager, number> & { fsi: Record<Usager, number> };
}

/** Accidents de la période par année (toutes les années de la période, même sans accident), gravité et usager. */
export function statistiquesAccidents(
  accidents: readonly { annee: number; gravite: Gravite; usager: Usager }[],
  periode: Periode | null,
): StatistiquesAccidents {
  const zero = <K extends string>(cles: readonly K[]) => Object.fromEntries(cles.map((c) => [c, 0])) as Record<K, number>;
  const parAnnee = periode ? Array.from({ length: periode.nbAnnees }, (_, i) => ({ annee: periode.debut + i, total: 0, fsi: 0, fi: 0 })) : [];
  const parGravite = zero(GRAVITES);
  const parUsager = { ...zero(USAGERS), fsi: zero(USAGERS) };
  for (const a of accidents) {
    const fsi = a.gravite === 'deces' || a.gravite === 'blessure_grave';
    const ligne = parAnnee.find((l) => l.annee === a.annee);
    if (ligne) {
      ligne.total++;
      if (fsi) ligne.fsi++;
      if (a.gravite === 'deces') ligne.fi++;
    }
    parGravite[a.gravite]++;
    parUsager[a.usager]++;
    if (fsi) parUsager.fsi[a.usager]++;
  }
  return { parAnnee, parGravite, parUsager };
}

/**
 * Étoiles d'une section de 1 km, d'après les segments de 100 m qui la recouvrent (règle de conception, US-410) :
 * pour les occupants, la section est « 1 ou 2 étoiles » si plus de la moitié de sa longueur l'est. Elle n'est pas classée
 * (null) tant que moins de la moitié de sa longueur a des étoiles calculées.
 */
export interface EtoilesSection {
  /** Longueur couverte par des segments notés (occupants). */
  kmNotes: number;
  /** Longueur couverte par des segments à 1 ou 2 étoiles (occupants). */
  kmFaibles: number;
  classe: 'faibles' | 'bonnes' | null;
}

export function etoilesDeSection(
  section: Pick<SectionAnalyse, 'pkDebut' | 'pkFin' | 'longueurKm'>,
  segments: readonly { pkDebut: number; pkFin: number; occupants: number | null }[],
): EtoilesSection {
  let notes = 0;
  let faibles = 0;
  for (const s of segments) {
    const commun = Math.min(s.pkFin, section.pkFin) - Math.max(s.pkDebut, section.pkDebut);
    if (commun <= 0 || s.occupants === null) continue;
    notes += commun;
    if (s.occupants <= 2) faibles += commun;
  }
  const moitie = section.longueurKm / 2;
  const km = (x: number) => Math.round(x * 1000) / 1000;
  return { kmNotes: km(notes), kmFaibles: km(faibles), classe: notes < moitie ? null : faibles > moitie ? 'faibles' : 'bonnes' };
}

/** Les 4 cases du croisement (cahier des charges §3.4). */
export const CASES_CROISEMENT = {
  danger_confirme: { titre: 'Danger confirmé', accidents: 'beaucoup', etoiles: '1 ou 2 étoiles', lecture: 'beaucoup d’accidents et une route mal notée' },
  risque_cache: { titre: 'Risque caché', accidents: 'peu', etoiles: '1 ou 2 étoiles', lecture: 'peu d’accidents connus, mais une route dangereuse' },
  comportement: {
    titre: 'Comportement',
    accidents: 'beaucoup',
    etoiles: '3 étoiles ou plus',
    lecture: 'beaucoup d’accidents sur une route bien notée : le comportement des usagers ?',
  },
  peu_risquee: { titre: 'Peu risquée', accidents: 'peu', etoiles: '3 étoiles ou plus', lecture: 'peu d’accidents et une route bien notée' },
} as const;
export type CaseCroisement = keyof typeof CASES_CROISEMENT;

/** « Beaucoup d'accidents » : niveau orange ou plus pour la mesure choisie (règle de conception, US-410). */
export const NIVEAU_BEAUCOUP_ACCIDENTS = 3;

/** La case d'une section, ou null si elle n'a pas encore d'étoiles, ou pas de niveau pour cette mesure (pas de TMJA). */
export function caseCroisement(niveau: NiveauRisque | null, etoiles: EtoilesSection): CaseCroisement | null {
  if (niveau === null || etoiles.classe === null) return null;
  const beaucoup = niveau >= NIVEAU_BEAUCOUP_ACCIDENTS;
  if (etoiles.classe === 'faibles') return beaucoup ? 'danger_confirme' : 'risque_cache';
  return beaucoup ? 'comportement' : 'peu_risquee';
}
