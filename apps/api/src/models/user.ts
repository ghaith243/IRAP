import { ROLES } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    nom: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Jamais renvoyé par défaut dans les requêtes (select: false).
    motDePasseHache: { type: String, required: true, select: false },
    roles: {
      type: [{ type: String, enum: [...ROLES] }],
      validate: { validator: (r: string[]) => r.length > 0, message: 'Au moins un rôle' },
    },
    actif: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema, 'users');
