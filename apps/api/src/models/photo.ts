import { CODES_ATTRIBUTS, STATUTS_IA, estValeurAutorisee } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';
import { pointSchema } from './geojson';

const photoSchema = new Schema(
  {
    // Identifiant créé par le téléphone : rend l'envoi idempotent (US-109).
    clientId: { type: String, required: true, unique: true },
    campagne: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    segment: { type: Schema.Types.ObjectId, ref: 'Segment', default: null },
    // Chemins relatifs au dossier PHOTOS_DIR (jamais l'image elle-même en base).
    fichier: { type: String, required: true },
    miniature: { type: String, default: null },
    position: { type: pointSchema, required: true },
    precisionM: { type: Number, default: null },
    capDeg: { type: Number, default: null, min: 0, max: 360 },
    vitesseKmh: { type: Number, default: null, min: 0 },
    prisLe: { type: Date, required: true },
    pk: { type: Number, default: null },
    horsItineraire: { type: Boolean, default: false },
    statutIA: { type: String, enum: [...STATUTS_IA], default: 'en_attente' },
    // Ce que l'IA a proposé pour cette photo (US-205). Le segment garde la synthèse de ses photos.
    predictions: {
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
            confiance: { type: Number, required: true, min: 0, max: 1 },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    versionModele: { type: String, default: null },
    analyseLe: { type: Date, default: null },
    essaisIA: { type: Number, default: 0 },
    erreurIA: { type: String, default: null },
    // Annotation manuelle pour le jeu d'entraînement (F2.10).
    annotation: {
      type: [
        new Schema(
          { nom: { type: String, enum: [...CODES_ATTRIBUTS], required: true }, valeur: { type: String, required: true } },
          { _id: false },
        ),
      ],
      default: undefined,
    },
  },
  { timestamps: true },
);

photoSchema.index({ campagne: 1, segment: 1 });
photoSchema.index({ campagne: 1, prisLe: 1 });
photoSchema.index({ statutIA: 1, essaisIA: 1, prisLe: 1 });
photoSchema.index({ position: '2dsphere' });

export type PhotoDoc = InferSchemaType<typeof photoSchema>;
export const Photo = model('Photo', photoSchema, 'photos');
