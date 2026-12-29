import { CODES_ATTRIBUTS, STATUTS_ANNOTATION, estValeurAutorisee } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Image extraite d'une vidéo de trajet, à annoter à la main pour entraîner l'IA (IA-201). À part des photos de campagne :
 * elle n'a ni position, ni segment, et elle peut venir de n'importe quelle route.
 */
const imageSchema = new Schema(
  {
    /** Nom du fichier dans PHOTOS_DIR/entrainement. */
    fichier: { type: String, required: true, unique: true },
    statut: { type: String, enum: [...STATUTS_ANNOTATION], default: 'a_annoter' },
    attributs: {
      type: [
        new Schema(
          {
            nom: { type: String, enum: [...CODES_ATTRIBUTS], required: true },
            valeur: {
              type: String,
              required: true,
              validate: {
                validator(this: { nom?: string }, v: string) {
                  return estValeurAutorisee(this.nom ?? '', v);
                },
                message: 'Valeur hors liste pour cet attribut',
              },
            },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    // IA-206 : propositions d'un modèle pré-entraîné, et annotation faite en les vérifiant ou non.
    propositions: { type: [new Schema({ nom: { type: String, required: true }, valeur: { type: String, required: true } }, { _id: false })], default: [] },
    preAnnotee: { type: Boolean, default: false },
    annotePar: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    annoteLe: { type: Date, default: null },
    /** Temps passé sur l'image : c'est le temps « à la main » auquel on comparera l'IA (F2.8). */
    dureeS: { type: Number, default: null, min: 0 },
    // L'image affichée chez un annotateur n'est pas donnée à un autre en même temps.
    reservePar: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reserveLe: { type: Date, default: null },
  },
  { timestamps: true },
);

imageSchema.index({ statut: 1, fichier: 1 });

export type ImageEntrainementDoc = InferSchemaType<typeof imageSchema>;
export const ImageEntrainement = model('ImageEntrainement', imageSchema, 'images_entrainement');