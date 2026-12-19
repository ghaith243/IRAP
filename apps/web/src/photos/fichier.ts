/** Adresse de l'image d'une photo : pleine taille, ou miniature (US-111). */
export const urlPhoto = (id: string, taille?: 'thumb') => `/api/v1/photos/${id}/file${taille ? `?size=${taille}` : ''}`;
