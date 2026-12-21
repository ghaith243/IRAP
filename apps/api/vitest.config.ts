import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Les tests avec base démarrent chacun un MongoDB en mémoire, en parallèle. Sur un PC chargé (Windows surtout),
    // le premier test d'un fichier peut dépasser les 5 s par défaut sans être faux : on laisse 20 s.
    testTimeout: 20_000,
  },
});
