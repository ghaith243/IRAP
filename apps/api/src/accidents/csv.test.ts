import { MODELE_CSV_ACCIDENTS } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { lireCsvAccidents } from './csv';

const valeurs = (csv: string) => {
  const r = lireCsvAccidents(csv);
  if ('erreur' in r) throw new Error(r.erreur);
  return r.lignes;
};

describe('lireCsvAccidents', () => {
  it('lit « ; », « , » et la tabulation, avec ou sans BOM, colonnes dans n’importe quel ordre', () => {
    const attendu = [{ ligne: 2, valeurs: { date: '31/01/2025', route: 'RN1', pk: '2.5', gravite: 'deces', usager: 'pieton' } }];
    expect(valeurs('\uFEFFdate;route;pk;gravite;usager\r\n31/01/2025;RN1;2.5;deces;pieton\r\n')).toEqual(attendu);
    expect(valeurs('Usager,Gravité,PK,Route,Date\npieton,deces,2.5,RN1,31/01/2025')).toEqual(attendu);
    expect(valeurs('date\troute\tpk\tgravite\tusager\n31/01/2025\tRN1\t2.5\tdeces\tpieton')).toEqual(attendu);
  });

  it('garde le numéro de ligne du fichier, même après une ligne vide', () => {
    expect(valeurs('date;route;pk;gravite;usager\n\n;;;;\na;b;c;d;e\n').map((l) => l.ligne)).toEqual([4]);
  });

  it('les guillemets protègent un séparateur et un guillemet', () => {
    expect(valeurs('date;route;pk;gravite;usager\na;"RN1 ; ""nord""";c;d;e')[0]).toMatchObject({ valeurs: { route: 'RN1 ; "nord"' } });
  });

  it('signale une ligne qui n’a pas le bon nombre de colonnes (virgule décimale dans un fichier à virgules)', () => {
    expect(valeurs('date,route,pk,gravite,usager\n31/01/2025,RN1,2,5,deces,pieton')).toEqual([{ ligne: 2, motif: '6 colonnes au lieu de 5' }]);
  });

  it('refuse un fichier vide, sans titres ou sans données', () => {
    expect(lireCsvAccidents(' \n')).toEqual({ erreur: 'Le fichier est vide' });
    expect(lireCsvAccidents('date;route;pk\n1;2;3')).toHaveProperty('erreur', expect.stringContaining('Il manque : gravite, usager'));
    expect(lireCsvAccidents('date;route;pk;gravite;usager\n')).toHaveProperty('erreur', expect.stringContaining('aucun accident'));
  });

  it('lit le modèle que l’écran propose', () => {
    expect(valeurs(MODELE_CSV_ACCIDENTS)).toHaveLength(2);
  });
});
