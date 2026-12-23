import { CATEGORIES_USAGERS, CODES_ATTRIBUTS, ORIGINES, STATUTS_SEGMENT, TYPES_COLLISION, estValeurAutorisee } from '@irap/shared';
import { Schema, model, type InferSchemaType } from 'mongoose';
import { ligneSchema } from './geojson';

/** Valide une valeur d'attribut par rapport à la liste autorisée de son attribut (nom). */
function valeurAutorisee(this: { nom?: string }, valeur: string | null | undefined): boolean {
  if (valeur === null || valeur === undefined) return true;
  return typeof this.nom === 'string' && estValeurAutorisee(this.nom, valeur);
}

/** Un des 8 attributs, intégré au segment (F2.2, F2.4). */
const attributSchema = new Schema(
  {
    nom: { type: String, enum: [...CODES_ATTRIBUTS], required: true },
    valeurIA: {
      type: String,
      default: null,
      validate: { validator: valeurAutorisee, message: 'Valeur IA hors liste pour cet attribut' },
    },
    confiance: { type: Number, default: null, min: 0, max: 1 },
    valeurFinale: {
      type: String,
      default: null,
      validate: { validator: valeurAutorisee, message: 'Valeur finale hors liste pour cet attribut' },
    },
    origine: { type: String, enum: [...ORIGINES, null], default: null },
    validePar: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    valideLe: { type: Date, default: null },
  },
  { _id: false },
);

/** Un terme du SRS, avec le détail du calcul (US-301). */
const termeSchema = new Schema(
  {
    type: { type: String, enum: [...TYPES_COLLISION], required: true },
    probabilite: { type: Number, required: true },
    gravite: { type: Number, required: true },
    facteurVitesse: { type: Number, default: null },
    score: { type: Number, required: true },
  },
  { _id: false },
);

/** Résultat pour une catégorie d'usagers. Un segment incomplet n'a pas de résultats du tout (`resultats` null). */
const resultatSchema = new Schema(
  {
    statut: { type: String, enum: ['calcule', 'non_applicable'], required: true },
    srs: { type: Number, default: null },
    etoiles: { type: Number, default: null, min: 1, max: 5 },
    termes: { type: [termeSchema], default: undefined },
    facteurDominant: { type: String, default: null },
  },
  { _id: false },
);

const segmentSchema = new Schema(
  {
    campagne: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    numero: { type: Number, required: true, min: 0 },
    pkDebut: { type: Number, required: true },
    pkFin: { type: Number, required: true },
    geometrie: { type: ligneSchema, required: true },
    vitesseMoyenneKmh: { type: Number, default: null },
    attributs: { type: [attributSchema], default: [] },
    statut: { type: String, enum: [...STATUTS_SEGMENT], default: 'a_valider' },
    // Dernière décision du valideur, validation ou rejet (US-206), et le temps qu'elle a pris (F2.8).
    controlePar: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    controleLe: { type: Date, default: null },
    dureeControleS: { type: Number, default: null, min: 0 },
    // US-209 : photo déclarée inutilisable, attributs saisis à la main.
    photoInutilisable: { type: Boolean, default: false },
    resultats: {
      type: new Schema(
        Object.fromEntries(CATEGORIES_USAGERS.map((c) => [c, { type: resultatSchema, default: null }])),
        { _id: false },
      ),
      default: null,
    },
    // Vitesse utilisée par le calcul, et vitesse limite du tronçon à ce moment-là.
    vitesseCalculKmh: { type: Number, default: null },
    vitesseLimiteKmh: { type: Number, default: null },
    calculeLe: { type: Date, default: null },
  },
  { timestamps: true },
);

segmentSchema.index({ campagne: 1, numero: 1 }, { unique: true });
segmentSchema.index({ geometrie: '2dsphere' });

export type SegmentDoc = InferSchemaType<typeof segmentSchema>;
export const Segment = model('Segment', segmentSchema, 'segments');