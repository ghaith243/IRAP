/** Paramètres du calcul en base, avec leur historique (F3.6, US-306). */
import { CLES_PARAMETRES, PARAMETRES_DEFAUT, type CleParametre, type ParametreLu, type ValeurParametre, type ValeursParametres } from '@irap/shared';
import type { Types } from 'mongoose';
import { Parametre } from '../models';

interface Changement {
  ancienneValeur: ValeurParametre;
  nouvelleValeur: ValeurParametre;
  auteur: { nom: string } | null;
  le: Date;
}

/** Crée avec leur valeur d'origine les paramètres absents (base remplie par une ancienne version du seed). */
async function completer(): Promise<void> {
  const presents = new Set(await Parametre.distinct('cle'));
  const absents = CLES_PARAMETRES.filter((cle) => !presents.has(cle));
  if (absents.length === 0) return;
  await Parametre.bulkWrite(
    absents.map((cle) => ({ updateOne: { filter: { cle }, update: { $setOnInsert: { valeur: PARAMETRES_DEFAUT[cle] } }, upsert: true } })),
    { ordered: false },
  );
}

const versLu = (p: { cle: string; valeur: unknown; historique: unknown }): ParametreLu => ({
  cle: p.cle as CleParametre,
  valeur: p.valeur as ValeurParametre,
  defaut: PARAMETRES_DEFAUT[p.cle as CleParametre],
  historique: (p.historique as Changement[])
    .map((h) => ({ ancienneValeur: h.ancienneValeur, nouvelleValeur: h.nouvelleValeur, auteur: h.auteur?.nom ?? null, le: h.le.toISOString() }))
    .reverse(),
});

/** Tous les paramètres, dans l'ordre du cahier des charges. */
export async function lireParametres(): Promise<ParametreLu[]> {
  await completer();
  const lus = await Parametre.find({ cle: { $in: CLES_PARAMETRES } }).populate('historique.auteur', 'nom').lean();
  const parCle = new Map(lus.map((p) => [p.cle, p]));
  return CLES_PARAMETRES.map((cle) => versLu(parCle.get(cle)!));
}

/**
 * Enregistre une valeur déjà contrôlée, et la trace dans l'historique. Une valeur identique ne laisse pas de trace.
 * Renvoie null si un autre administrateur a changé ce paramètre au même moment.
 */
export async function changerParametre(cle: CleParametre, valeur: ValeurParametre, auteur: Types.ObjectId): Promise<ParametreLu | null> {
  await completer();
  const avant = (await Parametre.findOne({ cle }).select('valeur updatedAt').lean())!;
  if (JSON.stringify(avant.valeur) !== JSON.stringify(valeur)) {
    const r = await Parametre.updateOne(
      { cle, updatedAt: avant.updatedAt },
      { $set: { valeur }, $push: { historique: { ancienneValeur: avant.valeur, nouvelleValeur: valeur, auteur, le: new Date() } } },
    );
    if (r.matchedCount === 0) return null;
  }
  return versLu((await Parametre.findOne({ cle }).populate('historique.auteur', 'nom').lean())!);
}

/** Les valeurs seules, pour le calcul des étoiles ; un paramètre absent de la base garde sa valeur d'origine. */
export async function lireValeurs(): Promise<ValeursParametres> {
  const lus = await Parametre.find({ cle: { $in: CLES_PARAMETRES } }).select('cle valeur').lean();
  return { ...PARAMETRES_DEFAUT, ...Object.fromEntries(lus.map((p) => [p.cle, p.valeur])) } as ValeursParametres;
}
