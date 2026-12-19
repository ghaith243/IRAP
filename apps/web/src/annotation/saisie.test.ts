import { CODES_ATTRIBUTS } from '@irap/shared';
import { describe, expect, it } from 'vitest';
import { estComplet } from '../validation/controle';
import { SAISIE_VIDE, actionSaisie, choisir, type Saisie } from './saisie';

const t = (key: string, extra = {}) => ({ key, repeat: false, ctrlKey: false, altKey: false, metaKey: false, ...extra });
const taper = (saisie: Saisie, touches: string) =>
  [...touches].reduce((s, key) => {
    const a = actionSaisie(t(key), s);
    return a?.type === 'saisie' ? a.saisie : s;
  }, saisie);

describe('saisie au clavier', () => {
  it('8 chiffres remplissent les 8 attributs', () => {
    const s = taper(SAISIE_VIDE, '23131222');
    expect(estComplet(s.choix)).toBe(true);
    expect(s.choix).toEqual({
      glissiere: 'absente', obstacle: 'lt_5m', accotement: 'large', separation: 'marquage_efface',
      intersection: 'aucune', trottoir: 'absent', pietons_cyclistes: 'non', voies: '2_plus',
    });
  });

  it('ignore un chiffre sans valeur : il n’y a pas de 3e choix pour la glissière', () => {
    expect(actionSaisie(t('3'), SAISIE_VIDE)).toBeNull();
  });

  it('après une correction, va au prochain attribut vide, ou reste en place si tout est rempli', () => {
    const s = choisir({ choix: { glissiere: 'absente', obstacle: 'aucun' }, actif: 'accotement' }, 'glissiere', 'presente');
    expect(s).toEqual({ choix: { glissiere: 'presente', obstacle: 'aucun' }, actif: 'accotement' });
    expect(choisir(taper(SAISIE_VIDE, '11111111'), 'trottoir', 'absent').actif).toBe('trottoir');
  });

  it('les flèches haut et bas changent d’attribut, sans sortir de la liste', () => {
    const actif = (key: string, s: Saisie) => (actionSaisie(t(key), s) as { saisie: Saisie }).saisie.actif;
    expect(actif('ArrowDown', SAISIE_VIDE)).toBe('obstacle');
    expect(actif('ArrowUp', SAISIE_VIDE)).toBe('glissiere');
    expect(actif('ArrowDown', { choix: {}, actif: CODES_ATTRIBUTS[7]! })).toBe('voies');
  });

  it('V, R et flèche gauche ; jamais une touche gardée enfoncée', () => {
    expect(actionSaisie(t('V'), SAISIE_VIDE)).toEqual({ type: 'enregistrer' });
    expect(actionSaisie(t('r'), SAISIE_VIDE)).toEqual({ type: 'reprendre' });
    expect(actionSaisie(t('ArrowLeft'), SAISIE_VIDE)).toEqual({ type: 'precedente' });
    expect(actionSaisie(t('v', { repeat: true }), SAISIE_VIDE)).toBeNull();
    expect(actionSaisie(t('r', { ctrlKey: true }), SAISIE_VIDE)).toBeNull();
  });
});
