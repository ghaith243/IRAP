import { Schema } from 'mongoose';

/** Ligne GeoJSON : tracé d'une route ou géométrie d'un segment. Coordonnées [longitude, latitude]. */
export const ligneSchema = new Schema(
  {
    type: { type: String, enum: ['LineString'], required: true, default: 'LineString' },
    coordinates: {
      type: [[Number]],
      required: true,
      validate: {
        validator: (c: number[][]) => c.length >= 2 && c.every((p) => p.length === 2),
        message: 'Une ligne doit avoir au moins 2 points [longitude, latitude]',
      },
    },
  },
  { _id: false },
);

/** Point GeoJSON : position d'une photo. */
export const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (c: number[]) => c.length === 2,
        message: 'Un point doit être [longitude, latitude]',
      },
    },
  },
  { _id: false },
);
