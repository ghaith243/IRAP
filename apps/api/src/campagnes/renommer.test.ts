import { mkdtemp, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renommer } from './photos';

const occupe = () => Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });

async function dossier() {
  const d = await mkdtemp(path.join(tmpdir(), 'irap-renommer-'));
  const provisoire = path.join(d, 'photo.jpg.tmp');
  await writeFile(provisoire, 'nouvelle');
  return { provisoire, chemin: path.join(d, 'photo.jpg') };
}

describe('renommer (envois parallèles de la même photo sous Windows)', () => {
  it('réessaie quand le fichier est occupé un instant, puis renomme', async () => {
    const { provisoire, chemin } = await dossier();
    const renommage = vi.fn().mockRejectedValueOnce(occupe()).mockRejectedValueOnce(occupe()).mockImplementation(rename);
    await renommer(provisoire, chemin, renommage);
    expect(renommage).toHaveBeenCalledTimes(3);
    expect(await readFile(chemin, 'utf8')).toBe('nouvelle');
  });

  it('toujours occupé : garde le fichier déjà posé par l’autre envoi', async () => {
    const { provisoire, chemin } = await dossier();
    await writeFile(chemin, 'deja');
    await renommer(provisoire, chemin, vi.fn().mockRejectedValue(occupe()));
    expect(await readFile(chemin, 'utf8')).toBe('deja');
  });

  it('toujours occupé sans fichier en place, ou autre erreur : l’erreur remonte', async () => {
    const { provisoire, chemin } = await dossier();
    await expect(renommer(provisoire, chemin, vi.fn().mockRejectedValue(occupe()))).rejects.toThrow('EPERM');
    const disque = Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
    const renommage = vi.fn().mockRejectedValue(disque);
    await expect(renommer(provisoire, chemin, renommage)).rejects.toThrow('ENOSPC');
    expect(renommage).toHaveBeenCalledTimes(1);
  });
});
