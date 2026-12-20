/** Calcul des étoiles des segments d'une campagne, et enregistrement en base (US-301, US-302). */
import {
  CATEGORIES_USAGERS,
  calculerEtoiles,
  completerAttributs,
  facteurDominant,
  statistiquesEtoiles,
  tronconDuSegment,
  verifierTroncons,
  vitesseDeCalcul,
  type AttributSegment,
  type BilanCalcul,
  type CalculSegment,
  type CarteEtoiles,
  type CategorieUsagers,
  type CodeAttribut,
  type EtatEtoiles,
  type ResultatCategorie,
  type Resultats,
  type SegmentDangereux,
  type StatistiquesCampagne,
  type Terme,
  type Troncon,
} from '@irap/shared';
import type { Types } from 'mongoose';
import { Campaign, Parametre, Route, Segment } from '../models';
import { lireValeurs } from '../parametres/parametres';

interface SegmentLu {
  numero: number;
  statut: string;
  attributs: AttributSegment[];
}

/** Les 8 valeurs finales ; null si le segment n'est pas validé ou s'il en manque une : il est alors « incomplet ». */
function valeursFinales(s: SegmentLu): Record<CodeAttribut, string> | null {
  if (s.statut !== 'valide') return null;
  const attributs = completerAttributs(s.attributs);
  if (attributs.some((a) => a.valeurFinale === null)) return null;
  return Object.fromEntries(attributs.map((a) => [a.nom, a.valeurFinale])) as Record<CodeAttribut, string>;
}

/**
 * Calcule les étoiles d'une campagne, ou seulement `autourDe` un segment et ses deux voisins : des piétons visibles sur un
 * segment rendent aussi ses voisins « applicables ». Un segment incomplet n'a pas de résultat.
 */
export async function calculerCampagne(campagne: Types.ObjectId, autourDe?: number): Promise<BilanCalcul> {
  const c = await Campaign.findById(campagne).select('route').lean();
  const route = c && (await Route.findById(c.route).select('troncons').lean());
  const troncons = (route?.troncons ?? []) as unknown as Troncon[];
  const parametres = await lireValeurs();

  const entre = (rayon: number) => (autourDe === undefined ? {} : { numero: { $gte: autourDe - rayon, $lte: autourDe + rayon } });
  const lus = await Segment.find({ campagne, ...entre(2) }).select('numero pkDebut pkFin statut attributs vitesseMoyenneKmh updatedAt').lean();
  const valeurs = new Map(lus.map((s) => [s.numero, valeursFinales(s as unknown as SegmentLu)]));
  const visibles = (numero: number) => [numero - 1, numero, numero + 1].some((n) => valeurs.get(n)?.pietons_cyclistes === 'oui');

  const calculeLe = new Date();
  const concernes = lus.filter((s) => autourDe === undefined || Math.abs(s.numero - autourDe) <= 1);
  let calcules = 0;
  const ecritures = concernes.map((s) => {
    const attributs = valeurs.get(s.numero);
    const troncon = tronconDuSegment(troncons, s);
    let resultats: Resultats | null = null;
    let vitesseCalculKmh: number | null = null;
    if (attributs && troncon) {
      vitesseCalculKmh = vitesseDeCalcul(troncon.vitesseLimite, s.vitesseMoyenneKmh ?? null);
      const vus = visibles(s.numero);
      resultats = calculerEtoiles(
        { attributs, vitesseKmh: vitesseCalculKmh, pietonsPresents: troncon.pietonsAttendus || vus, cyclistesPresents: troncon.cyclistesAttendus || vus },
        parametres,
      );
      calcules += 1;
    }
    return {
      updateOne: {
        // Un segment décidé entre-temps aura son propre calcul : on n'écrit pas un résultat déjà dépassé.
        filter: { _id: s._id, updatedAt: s.updatedAt },
        update: { $set: { resultats, vitesseCalculKmh, vitesseLimiteKmh: troncon?.vitesseLimite ?? null, calculeLe: resultats ? calculeLe : null } },
        // updatedAt sert de version à l'écran de validation : un calcul ne doit pas faire refuser une décision.
        timestamps: false,
      },
    };
  });
  if (ecritures.length > 0) await Segment.bulkWrite(ecritures as Parameters<typeof Segment.bulkWrite>[0]);
  return { calcules, incomplets: concernes.length - calcules };
}

interface CalculEnBase {
  resultats?: unknown;
  vitesseCalculKmh?: number | null;
  vitesseLimiteKmh?: number | null;
  calculeLe?: Date | null;
}

/** Met en forme ce qui est en base ; null si le segment est incomplet ou pas encore calculé. */
export function versCalcul(s: CalculEnBase): CalculSegment | null {
  const lus = s.resultats as Record<string, { statut: string; srs: number; etoiles: number; termes: Terme[] }> | null | undefined;
  if (!lus || !s.calculeLe) return null;
  const resultats = Object.fromEntries(
    CATEGORIES_USAGERS.map((c): [string, ResultatCategorie] => {
      const r = lus[c];
      return [c, r?.statut === 'calcule' ? { statut: 'calcule', srs: r.srs, etoiles: r.etoiles, termes: r.termes } : { statut: 'non_applicable' }];
    }),
  ) as Resultats;
  return { vitesseKmh: s.vitesseCalculKmh ?? 0, vitesseLimite: s.vitesseLimiteKmh ?? 0, resultats, le: s.calculeLe.toISOString() };
}

/** Paramètres qui entrent dans le calcul : ni l'IA, ni la collecte, ni la carte du risque. */
const DU_CALCUL = /^(sr|cf|ci|vitesse|pl|cl|cc|cycliste|bandes)\./;

/** Segments calculés et incomplets, et s'il faut relancer le calcul (paramètre ou route changés depuis, segment oublié). */
export async function lireEtatEtoiles(campagne: Types.ObjectId): Promise<EtatEtoiles> {
  const [total, calcules, valides, ancien, c] = await Promise.all([
    Segment.countDocuments({ campagne }),
    Segment.countDocuments({ campagne, calculeLe: { $ne: null } }),
    Segment.countDocuments({ campagne, statut: 'valide' }),
    Segment.findOne({ campagne, calculeLe: { $ne: null } }).sort({ calculeLe: 1 }).select('calculeLe').lean(),
    Campaign.findById(campagne).select('route').lean(),
  ]);
  const route = c && (await Route.findById(c.route).select('pkDebut pkFin troncons updatedAt').lean());
  const complets = route ? verifierTroncons(route.pkDebut, route.pkFin, route.troncons).length === 0 : false;
  const depuis = ancien?.calculeLe;
  const change =
    depuis !== null &&
    depuis !== undefined &&
    ((route?.updatedAt ?? depuis) > depuis || (await Parametre.exists({ cle: DU_CALCUL, 'historique.le': { $gt: depuis } })) !== null);
  return { calcules, incomplets: total - calcules, aRecalculer: change || (complets && valides > calcules) };
}

/** Tous les segments de la campagne avec leurs étoiles, en GeoJSON, dans l'ordre des PK (US-303). */
export async function lireCarte(campagne: Types.ObjectId): Promise<CarteEtoiles> {
  const segments = await Segment.find({ campagne })
    .sort({ numero: 1 })
    .select(['numero', 'pkDebut', 'pkFin', 'geometrie', 'calculeLe', ...CATEGORIES_USAGERS.map((c) => `resultats.${c}.etoiles`)])
    .lean();
  return {
    type: 'FeatureCollection',
    features: segments.map((s) => {
      const r = s.resultats as Record<string, { etoiles?: number | null } | null> | null | undefined;
      return {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: s.geometrie.coordinates as unknown as [number, number][] },
        properties: {
          id: String(s._id),
          numero: s.numero,
          pkDebut: s.pkDebut,
          pkFin: s.pkFin,
          etoiles:
            r && s.calculeLe
              ? (Object.fromEntries(CATEGORIES_USAGERS.map((c) => [c, r[c]?.etoiles ?? null])) as Record<CategorieUsagers, number | null>)
              : null,
        },
      };
    }),
  };
}

/** Segments à 1 ou 2 étoiles pour une catégorie d'usagers, du plus dangereux au moins dangereux (F3.5, US-305). */
export async function lirePires(campagne: Types.ObjectId, categorie: CategorieUsagers): Promise<SegmentDangereux[]> {
  const segments = await Segment.find({ campagne, calculeLe: { $ne: null }, [`resultats.${categorie}.etoiles`]: { $in: [1, 2] } })
    .sort({ [`resultats.${categorie}.srs`]: -1, numero: 1 })
    .select(['numero', 'pkDebut', 'pkFin', 'attributs', `resultats.${categorie}`])
    .lean();
  return segments.map((s) => {
    const r = (s.resultats as unknown as Record<CategorieUsagers, { srs: number; etoiles: number; termes: Terme[] }>)[categorie];
    const finales = Object.fromEntries(completerAttributs(s.attributs as AttributSegment[]).map((a) => [a.nom, a.valeurFinale ?? ''])) as Record<CodeAttribut, string>;
    return { id: String(s._id), pkDebut: s.pkDebut, pkFin: s.pkFin, srs: r.srs, etoiles: r.etoiles, facteur: facteurDominant(r.termes, finales) };
  });
}

/** Part du linéaire à chaque niveau d'étoiles, par catégorie, et la cible de 2030 (F3.4, US-304). */
export async function lireStatistiques(campagne: Types.ObjectId): Promise<StatistiquesCampagne> {
  const [carte, parametres] = await Promise.all([lireCarte(campagne), lireValeurs()]);
  return { cible: parametres['stats.cible_3_etoiles'] as number, categories: statistiquesEtoiles(carte.features.map((f) => f.properties)) };
}
