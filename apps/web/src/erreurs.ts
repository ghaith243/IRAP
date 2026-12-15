import { ErreurApi } from './api';

/** Le message de l'API, avec le détail champ par champ (ou la liste des problèmes) s'il y en a. */
export function messageErreur(e: unknown): string {
  if (!(e instanceof ErreurApi)) return 'Une erreur inattendue est survenue.';
  const d = e.details;
  let details: string[] = [];
  if (d && typeof d === 'object') {
    const valeurs = Array.isArray((d as { problemes?: unknown }).problemes)
      ? ((d as { problemes: unknown[] }).problemes)
      : Object.values(d as Record<string, unknown>);
    details = valeurs.filter((v): v is string => typeof v === 'string');
  }
  return details.length > 0 ? `${e.message} : ${details.join(' ; ')}` : e.message;
}

/** « 12,5 » ou « 12.5 » → 12.5 ; vide ou illisible → null. */
export function nombreOuNull(texte: string): number | null {
  const t = texte.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
