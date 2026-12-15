/** Capture d'une image du flux caméra, sans appui (US-107) : 1280 px de large au plus, JPEG qualité 0,8. */

export const LARGEUR_MAX_PX = 1280;
export const QUALITE_JPEG = 0.8;
export const LARGEUR_MINIATURE_PX = 320;
const QUALITE_MINIATURE = 0.7;

export interface ImageCapturee {
  image: Blob;
  miniature: Blob;
  largeur: number;
  hauteur: number;
}

/** Réduit une image à `max` px de large en gardant ses proportions ; ne l'agrandit jamais. */
export function dimensionsCapture(largeur: number, hauteur: number, max = LARGEUR_MAX_PX): { largeur: number; hauteur: number } {
  if (largeur <= 0 || hauteur <= 0) throw new Error("L'image n'a pas de dimensions");
  const l = Math.min(max, largeur);
  return { largeur: l, hauteur: Math.round((hauteur * l) / largeur) };
}

function versJpeg(canvas: HTMLCanvasElement, qualite: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Échec de la compression JPEG'))), 'image/jpeg', qualite);
  });
}

function dessiner(source: CanvasImageSource, largeur: number, hauteur: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = largeur;
  canvas.height = hauteur;
  const contexte = canvas.getContext('2d');
  if (!contexte) throw new Error('Canvas indisponible');
  contexte.drawImage(source, 0, 0, largeur, hauteur);
  return canvas;
}

/** Image JPEG (1280 px au plus) et miniature (320 px) d'une vidéo ou d'un canvas. */
export async function capturerImage(source: CanvasImageSource, largeurSource: number, hauteurSource: number): Promise<ImageCapturee> {
  const { largeur, hauteur } = dimensionsCapture(largeurSource, hauteurSource);
  const complet = dessiner(source, largeur, hauteur);
  const petit = dimensionsCapture(largeur, hauteur, LARGEUR_MINIATURE_PX);
  const reduit = dessiner(complet, petit.largeur, petit.hauteur);
  const [image, miniature] = await Promise.all([versJpeg(complet, QUALITE_JPEG), versJpeg(reduit, QUALITE_MINIATURE)]);
  return { image, miniature, largeur, hauteur };
}
