import { CLASSES_ROUTE } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';
import { ligneSchema } from './geojson';

/** Tronçon intégré à la route (F1.2) : vitesse limite et présence attendue de piétons et de cyclistes. */
const tronconSchema = new Schema(
  {
    pkDebut: { type: Number, required: true, min: 0 },
    pkFin: { type: Number, required: true, min: 0 },
    vitesseLimite: { type: Number, required: true, min: 10, max: 130 },
    pietonsAttendus: { type: Boolean, default: false },
    cyclistesAttendus: { type: Boolean, default: false },
  },
  { _id: false },
);

const routeSchema = new Schema(
  {
    nom: { type: String, required: true, unique: true, trim: true },
    classe: { type: String, enum: [...CLASSES_ROUTE], required: true },
    pkDebut: { type: Number, required: true, min: 0 },
    pkFin: { type: Number, required: true, min: 0 },
    trace: { type: ligneSchema, required: true },
    troncons: { type: [tronconSchema], default: [] },
    // true pour la route de démonstration créée par « npm run seed » (tracé approximatif).
    demo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

routeSchema.index({ trace: '2dsphere' });

// Mongoose 9 ne passe plus `next` aux hooks : le hook se termine simplement.
routeSchema.pre('validate', function () {
  if (this.pkFin <= this.pkDebut) {
    this.invalidate('pkFin', 'Le PK de fin doit être supérieur au PK de début');
  }
});

export type RouteDoc = InferSchemaType<typeof routeSchema>;
export const Route = model('Route', routeSchema, 'routes');
