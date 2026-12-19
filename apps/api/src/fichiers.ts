/** Envoi d'une image au navigateur (US-111, IA-201, QL-501). L'accès a déjà été contrôlé par la route. */
import type { NextFunction, Response } from 'express';
import { repondreErreur } from './erreurs';

/**
 * `no-cache` : le navigateur garde l'image mais redemande à l'API avant chaque affichage. L'API contrôle donc la session
 * à chaque fois, et répond 304 sans renvoyer l'image si rien n'a changé. Avec une durée de cache, une photo déjà vue
 * resterait lisible sur un PC partagé après la déconnexion.
 */
export function envoyerImage(res: Response, racine: string, fichier: string, next: NextFunction): void {
  const options = { root: racine, headers: { 'Cache-Control': 'private, no-cache' }, cacheControl: false };
  res.sendFile(fichier, options, (erreur?: Error & { status?: number }) => {
    if (!erreur || res.headersSent) return;
    res.set('Cache-Control', 'no-store');
    if (erreur.status === 404) return repondreErreur(res, 404, 'introuvable', 'Le fichier de cette image est introuvable sur le serveur');
    next(erreur);
  });
}
