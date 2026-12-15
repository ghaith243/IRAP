import { CODES_ATTRIBUTS } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';

/** Paramètre de calcul modifiable par l'administrateur, avec son historique intégré (F3.6). */
const parametreSchema = new Schema(
  {
    cle: { type: String, required: true, unique: true },
    valeur: { type: Schema.Types.Mixed, required: true },
    historique: {
      type: [
        new Schema(
          {
            ancienneValeur: { type: Schema.Types.Mixed },
            nouvelleValeur: { type: Schema.Types.Mixed },
            auteur: { type: Schema.Types.ObjectId, ref: 'User', default: null },
            le: { type: Date, default: Date.now },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true },
);

/** Mesure de la qualité du modèle par attribut, sur le jeu de test (F2.7, F2.11). */
const mesureIASchema = new Schema(
  {
    versionModele: { type: String, required: true },
    attribut: { type: String, enum: [...CODES_ATTRIBUTS], required: true },
    precisionGlobale: { type: Number, required: true, min: 0, max: 1 },
    parValeur: {
      type: [
        new Schema(
          { valeur: String, precision: Number, rappel: Number, support: Number },
          { _id: false },
        ),
      ],
      default: [],
    },
    decisionPlanB: { type: String, enum: ['propose', 'suggestion', 'manuel'], required: true },
    evalueLe: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
mesureIASchema.index({ versionModele: 1, attribut: 1 }, { unique: true });

export type ParametreDoc = InferSchemaType<typeof parametreSchema>;
export type MesureIADoc = InferSchemaType<typeof mesureIASchema>;
export const Parametre = model('Parametre', parametreSchema, 'parameters');
export const MesureIA = model('MesureIA', mesureIASchema, 'ai_metrics');
