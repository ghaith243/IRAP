/** Le serveur de développement est visible sur le Wi-Fi : il ne doit servir que le code du web, jamais les photos (QL-501). */
import path from 'node:path';
import { isFileLoadingAllowed, normalizePath, resolveConfig } from 'vite';
import { expect, it } from 'vitest';

it('sert le code du web, mais ni les photos, ni les images, ni le code de l’API, ni .env', async () => {
  const web = process.cwd();
  const racine = path.resolve(web, '../..');
  const config = await resolveConfig({ root: web, configFile: path.join(web, 'vite.config.ts'), logLevel: 'silent' }, 'serve');
  const servi = (relatif: string) => isFileLoadingAllowed(config, normalizePath(path.join(racine, relatif)));
  expect(servi('apps/web/src/main.tsx')).toBe(true);
  expect(servi('packages/shared/src/index.ts')).toBe(true);
  expect(servi('node_modules/react/index.js')).toBe(true);
  for (const interdit of ['data/photos/c/p.jpg', 'data/images/t_00001.jpg', 'apps/api/src/app.ts', '.env']) {
    expect(servi(interdit), interdit).toBe(false);
  }
});
