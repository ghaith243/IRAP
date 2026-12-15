import type { Response } from 'express';

/** Format d'erreur commun de l'API : { code, message, details }. */
export function repondreErreur(res: Response, statut: number, code: string, message: string, details: unknown = null) {
  res.status(statut).json({ code, message, details });
}
