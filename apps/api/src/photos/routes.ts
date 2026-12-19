/**
 * Fichier d'une photo (US-111) : GET /photos/:id/file, ou ?size=thumb pour la miniature.
 * Les balises <img> envoient le cookie de session : l'accès est contrôlé comme pour le reste de l'API.
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { repondreErreur } from '../erreurs';
import { envoyerImage } from '../fichiers';
import { Photo } from '../models';

/** À monter derrière exigerConnexion et exigerRole('valideur', 'consultant'). */
export function routesPhotos(photosDir: string): Router {
  const routeur = Router();

  routeur.get('/:id/file', async (req, res, next) => {
    try {
      const { size } = req.query;
      if (size !== undefined && size !== 'thumb') {
        return repondreErreur(res, 400, 'requete_invalide', 'Requête invalide', { size: 'La seule taille possible est « thumb »' });
      }
      const introuvable = () => repondreErreur(res, 404, 'introuvable', 'Photo introuvable');
      if (!mongoose.isValidObjectId(req.params.id)) return introuvable();
      const photo = await Photo.findById(req.params.id).select('fichier miniature').lean();
      if (!photo) return introuvable();

      const fichier = size === 'thumb' ? (photo.miniature ?? photo.fichier) : photo.fichier;
      envoyerImage(res, photosDir, fichier, next);
    } catch (erreur) {
      next(erreur);
    }
  });

  return routeur;
}
