/** Sections d'analyse du risque : découpage d'une route d'après ses PK, et rattachement des accidents (F4.4, US-404). */
import type { Gravite } from './domaine';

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

/** Une section avec ses accidents (GET /routes/:id/sections). Tous les accidents, sans période : la période arrive avec US-405. */
export interface SectionAvecAccidents extends SectionAnalyse {
  accidents: Record<Gravite, number> & { total: number };
}

export interface SectionsRoute {
  route: { id: string; nom: string; pkDebut: number; pkFin: number };
  /** Paramètre risque.longueur_section_km au moment de la lecture. */
  longueurKm: number;
  sections: SectionAvecAccidents[];
  /** Accidents dont le PK sort de la route (ne devrait pas arriver : la route ne peut pas être raccourcie). */
  horsRoute: number;
}

/** Compte les accidents de chaque section d'après leur PK. */
export function rattacherAccidents(
  sections: readonly SectionAnalyse[],
  accidents: readonly { pk: number; gravite: Gravite }[],
): { sections: SectionAvecAccidents[]; horsRoute: number } {
  const resultat = sections.map((s) => ({ ...s, accidents: { total: 0, deces: 0, blessure_grave: 0, blessure_legere: 0 } }));
  let horsRoute = 0;
  for (const a of accidents) {
    const i = indexSection(sections, a.pk);
    if (i === null) {
      horsRoute++;
      continue;
    }
    resultat[i]!.accidents.total++;
    resultat[i]!.accidents[a.gravite]++;
  }
  return { sections: resultat, horsRoute };
}
