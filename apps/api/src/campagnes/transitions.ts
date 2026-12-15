import type { StatutCampagne } from '@irap/shared';

/**
 * Changements de statut permis au collecteur (et, pour l'instant, à l'administrateur) :
 * preparee → en_cours quand il démarre, en_cours → terminee quand il confirme la fin.
 * La validation (terminee → validee) viendra avec le valideur.
 */
const TRANSITIONS: Partial<Record<StatutCampagne, readonly StatutCampagne[]>> = {
  preparee: ['en_cours'],
  en_cours: ['terminee'],
};

export function transitionAutorisee(de: StatutCampagne, vers: StatutCampagne): boolean {
  return TRANSITIONS[de]?.includes(vers) ?? false;
}
