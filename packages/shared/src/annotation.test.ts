import { describe, expect, it } from 'vitest';
import { csvAnnotations, trajetDe, type ValeursAttributs } from './annotation';
import { ATTRIBUTS, CODES_ATTRIBUTS } from './attributs';

const attributs = Object.fromEntries(CODES_ATTRIBUTS.map((nom) => [nom, ATTRIBUTS[nom].valeurs[0]])) as ValeursAttributs;

describe('trajetDe', () => {
  it('retire le numéro de l’image et l’extension', () => {
    expect(trajetDe('rn1_aller_2026-12-20_matin_00012.jpg')).toBe('rn1_aller_2026-12-20_matin');
    expect(trajetDe('photo.jpg')).toBe('photo');
  });
});

describe('csvAnnotations', () => {
  it('écrit le nom de l’image et les 8 attributs', () => {
    expect(csvAnnotations([{ fichier: 'a_00001.jpg', attributs }])).toBe(
      'fichier,glissiere,obstacle,accotement,separation,intersection,trottoir,pietons_cyclistes,voies\n' +
        'a_00001.jpg,presente,aucun,large,terre_plein,aucune,present,oui,1\n',
    );
  });

  it('protège une virgule ou un guillemet dans le nom', () => {
    expect(csvAnnotations([{ fichier: 'a, "b".jpg', attributs }]).split('\n')[1]).toMatch(/^"a, ""b""\.jpg",presente,/);
  });
});
