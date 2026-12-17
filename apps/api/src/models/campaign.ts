import { SENS, STATUTS_CAMPAGNE } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';

const campaignSchema = new Schema(
  {
    route: { type: Schema.Types.ObjectId, ref: 'Route', required: true },
    sens: { type: String, enum: [...SENS], required: true },
    // Partie de la route à photographier. null (campagnes d'avant ces champs) : toute la route.
    pkDebut: { type: Number, default: null, min: 0 },
    pkFin: { type: Number, default: null, min: 0 },
    date: { type: Date, required: true },
    vehicule: { type: String, trim: true, default: '' },
    pasPhotoKm: { type: Number, default: 0.1, min: 0.01, max: 1 },
    collecteur: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    statut: { type: String, enum: [...STATUTS_CAMPAGNE], default: 'preparee' },
  },
  { timestamps: true },
);

campaignSchema.index({ route: 1 });
campaignSchema.index({ collecteur: 1 });

export type CampaignDoc = InferSchemaType<typeof campaignSchema>;
export const Campaign = model('Campaign', campaignSchema, 'campaigns');
