/** Jeu fictif (US-412) : reproductible, plausible, et ses erreurs volontaires sont bien refusées par le contrôle d'import. */
import { describe, expect, it } from 'vitest';
import { chercherRoute, cleDoublon, controlerAccident } from '../accidents/controle';
import { lireCsvAccidents } from '../accidents/csv';
import { ERREURS_VOLONTAIRES, csvJeuFictif, genererAccidents, genererTrafic } from './fictif';

const ROUTE = { nom: 'RN1 (démo)', pkDebut: 0, pkFin: 25 };

describe('jeu fictif d’accidents', () => {
  it('reproductible : la même graine donne exactement le même fichier, une autre graine un autre', () => {
    expect(csvJeuFictif({ route: ROUTE }).csv).toBe(csvJeuFictif({ route: ROUTE }).csv);
    expect(csvJeuFictif({ route: ROUTE, graine: 7 }).csv).not.toBe(csvJeuFictif({ route: ROUTE }).csv);
  });

  it('environ 300 accidents de 2017 à 2021, sur la route, sans doublon, avec toutes les gravités et tous les usagers', () => {
    const a = genererAccidents({ route: ROUTE });
    expect(a).toHaveLength(300);
    expect(a.every((x) => x.pk >= 0 && x.pk <= 25 && x.date >= '2017-01-01' && x.date <= '2021-12-31')).toBe(true);
    expect(new Set(a.map((x) => `${x.date}|${x.pk}|${x.gravite}`)).size).toBe(300);
    expect(new Set(a.map((x) => x.gravite))).toEqual(new Set(['deces', 'blessure_grave', 'blessure_legere']));
    expect(new Set(a.map((x) => x.usager)).size).toBe(4);
    expect(new Set(a.map((x) => x.date.slice(0, 4))).size).toBe(5);
  });

  it('une ligne en erreur par motif, à la fin du fichier', () => {
    const { csv, valides, erreurs } = csvJeuFictif({ route: ROUTE });
    expect(valides).toBe(300);
    expect(erreurs).toBe(ERREURS_VOLONTAIRES.length);
    expect(csv.trim().split('\n')).toHaveLength(1 + 300 + ERREURS_VOLONTAIRES.length);
  });

  it('le contrôle d’import accepte les 300 lignes valides et refuse chaque erreur volontaire', () => {
    const lu = lireCsvAccidents(csvJeuFictif({ route: ROUTE }).csv);
    if (!('lignes' in lu)) throw new Error(lu.erreur);
    const route = chercherRoute([{ id: 'r1', ...ROUTE }]);
    const vus = new Set<string>();
    let acceptees = 0;
    const refus: string[] = [];
    for (const l of lu.lignes) {
      if (!('valeurs' in l)) {
        refus.push(l.motif);
        continue;
      }
      const verdict = controlerAccident(l.valeurs, route(l.valeurs.route), '2026-12-21');
      if ('champs' in verdict) refus.push(Object.keys(verdict.champs).join(','));
      else if (vus.has(cleDoublon(verdict.accident))) refus.push('doublon');
      else {
        vus.add(cleDoublon(verdict.accident));
        acceptees++;
      }
    }
    expect(acceptees).toBe(300);
    expect(refus).toEqual(['date', 'date', 'route', 'pk', 'pk', 'gravite', 'usager', 'doublon']);
  });

  it('TMJA fictifs : début et fin de période pour la route, et une portion plus chargée', () => {
    const t = genererTrafic({ route: ROUTE });
    expect(t.map((x) => [x.annee, x.pkDebut === null])).toEqual([
      [2017, true],
      [2021, true],
      [2021, false],
    ]);
    expect(t.every((x) => Number.isInteger(x.tmja) && x.tmja > 0)).toBe(true);
  });
});
