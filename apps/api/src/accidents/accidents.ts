/** Accidents en base : liste, contrôle d'un fichier et import (US-401, US-402). */
import type { AccidentLu, ListeAccidents, RapportImport } from '@irap/shared';
import type { Types } from 'mongoose';
import { Accident, Route } from '../models';
import { chercherRoute, cleDoublon, controlerAccident, type AccidentValide, type RouteConnue } from './controle';
import { lireCsvAccidents } from './csv';

export const LIMITE_LISTE = 100;

export const enJour = (date: string) => new Date(`${date}T00:00:00Z`);
const versJour = (date: Date) => date.toISOString().slice(0, 10);

interface RouteLue {
  _id: Types.ObjectId;
  nom: string;
  pkDebut: number;
  pkFin: number;
}
export const versRouteConnue = (r: RouteLue): RouteConnue => ({ id: String(r._id), nom: r.nom, pkDebut: r.pkDebut, pkFin: r.pkFin });

export async function listerAccidents(route?: string): Promise<ListeAccidents> {
  const filtre = route ? { route } : {};
  const [total, lus, routes] = await Promise.all([
    Accident.countDocuments(filtre),
    Accident.find(filtre).sort({ date: -1, _id: -1 }).limit(LIMITE_LISTE).lean(),
    Route.find().select('nom').lean(),
  ]);
  const noms = new Map(routes.map((r) => [String(r._id), r.nom]));
  return {
    total,
    accidents: lus.map(
      (a): AccidentLu => ({
        id: String(a._id),
        route: { id: String(a.route), nom: noms.get(String(a.route)) ?? '(route supprimée)' },
        date: versJour(a.date),
        pk: a.pk,
        gravite: a.gravite,
        usager: a.usager,
        source: a.source,
      }),
    ),
  };
}

/** Clés des accidents déjà en base qui pourraient faire doublon avec ceux du fichier. */
async function clesEnBase(accidents: readonly AccidentValide[]): Promise<Set<string>> {
  if (accidents.length === 0) return new Set();
  const dates = accidents.map((a) => a.date).sort();
  const lus = await Accident.find({
    route: { $in: [...new Set(accidents.map((a) => a.route))] },
    date: { $gte: enJour(dates[0]!), $lte: enJour(dates.at(-1)!) },
  })
    .select('route date pk gravite')
    .lean();
  return new Set(lus.map((a) => cleDoublon({ route: String(a.route), date: versJour(a.date), pk: a.pk, gravite: a.gravite })));
}

/** Contrôle chaque ligne du fichier ; avec `ecrire`, importe ensuite les lignes valides, et elles seules. */
export async function importerAccidents(
  csv: string,
  { ecrire, fictif }: { ecrire: boolean; fictif: boolean },
): Promise<{ rapport: RapportImport } | { erreur: string }> {
  const lu = lireCsvAccidents(csv);
  if ('erreur' in lu) return lu;

  const trouver = chercherRoute((await Route.find().select('nom pkDebut pkFin').lean()).map(versRouteConnue));
  const erreurs: RapportImport['erreurs'] = [];
  const corrects: { ligne: number; accident: AccidentValide }[] = [];
  for (const l of lu.lignes) {
    if ('motif' in l) {
      erreurs.push({ ligne: l.ligne, motifs: [l.motif] });
      continue;
    }
    const verdict = controlerAccident(l.valeurs, trouver(l.valeurs.route));
    if ('champs' in verdict) erreurs.push({ ligne: l.ligne, motifs: Object.values(verdict.champs) });
    else corrects.push({ ligne: l.ligne, accident: verdict.accident });
  }

  const enBase = await clesEnBase(corrects.map((c) => c.accident));
  const vues = new Map<string, number>();
  const aImporter: AccidentValide[] = [];
  for (const { ligne, accident } of corrects) {
    const cle = cleDoublon(accident);
    const premiere = vues.get(cle);
    if (enBase.has(cle)) erreurs.push({ ligne, motifs: ['doublon : cet accident est déjà enregistré'] });
    else if (premiere !== undefined) erreurs.push({ ligne, motifs: [`doublon de la ligne ${premiere}`] });
    else {
      vues.set(cle, ligne);
      aImporter.push(accident);
    }
  }
  erreurs.sort((a, b) => a.ligne - b.ligne);

  let importes: number | null = null;
  if (ecrire) {
    importes = 0;
    if (aImporter.length > 0) {
      // « Insérer si absent » : deux imports lancés en même temps ne créent pas de doublon.
      const r = await Accident.bulkWrite(
        aImporter.map(({ usager, date, ...cle }) => ({
          updateOne: {
            filter: { ...cle, date: enJour(date) },
            update: { $setOnInsert: { usager, source: fictif ? 'fictif' : 'import' } },
            upsert: true,
          },
        })),
        { ordered: false },
      );
      importes = r.upsertedCount;
    }
  }
  return { rapport: { total: lu.lignes.length, valides: aImporter.length, erreurs, importes } };
}
