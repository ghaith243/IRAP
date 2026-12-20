import { GRAVITES, SOURCES_ACCIDENT, USAGERS } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';

/** Accident (F4.1). source = 'fictif' pour le jeu de démonstration, toujours signalé comme tel. */
const accidentSchema = new Schema(
  {
    route: { type: Schema.Types.ObjectId, ref: 'Route', required: true },
    pk: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    gravite: { type: String, enum: [...GRAVITES], required: true },
    usager: { type: String, enum: [...USAGERS], required: true },
    section: { type: Schema.Types.ObjectId, ref: 'Section', default: null },
    source: { type: String, enum: [...SOURCES_ACCIDENT], default: 'saisie' },
  },
  { timestamps: true },
);
// Même date, route, PK et gravité : c'est un doublon (US-402).
accidentSchema.index({ route: 1, pk: 1, date: 1, gravite: 1 }, { unique: true });

/** Trafic moyen journalier annuel d'une route ou d'une portion de route (F4.3). */
const traficSchema = new Schema(
  {
    route: { type: Schema.Types.ObjectId, ref: 'Route', required: true },
    pkDebut: { type: Number, default: null },
    pkFin: { type: Number, default: null },
    tmja: { type: Number, required: true, min: 1 },
    annee: { type: Number, required: true, min: 1990, max: 2100 },
    source: { type: String, enum: ['saisie', 'fictif'], default: 'saisie' },
  },
  { timestamps: true },
);
traficSchema.index({ route: 1, annee: 1 });

/** Résultat d'analyse d'une section pour une période (F4.4 à F4.7). */
const sectionSchema = new Schema(
  {
    route: { type: Schema.Types.ObjectId, ref: 'Route', required: true },
    pkDebut: { type: Number, required: true },
    pkFin: { type: Number, required: true },
    periode: {
      debut: { type: Number, required: true },
      fin: { type: Number, required: true },
    },
    fsi: { type: Number, default: 0 },
    fi: { type: Number, default: 0 },
    densite: { type: Number, default: null },
    risqueTrafic: { type: Number, default: null },
    tmjaUtilise: { type: Number, default: null },
    niveau: { type: Number, default: null, min: 1, max: 5 },
  },
  { timestamps: true },
);
sectionSchema.index({ route: 1, 'periode.debut': 1, 'periode.fin': 1 });

export type AccidentDoc = InferSchemaType<typeof accidentSchema>;
export type TraficDoc = InferSchemaType<typeof traficSchema>;
export type SectionDoc = InferSchemaType<typeof sectionSchema>;
export const Accident = model('Accident', accidentSchema, 'accidents');
export const Trafic = model('Trafic', traficSchema, 'traffic');
export const Section = model('Section', sectionSchema, 'sections');
