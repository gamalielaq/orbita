import { lstat } from 'node:fs/promises';
import { win32 as path } from 'node:path';
import type { ProjectObservation } from '../../shared/project-api.js';

// Passive metadata detection only: no git executable, hooks, config or branch reads.
export async function detectGit(directory: string): Promise<ProjectObservation['git']> {
  let current = directory;
  for (let depth = 0; depth < 64; depth++) {
    try {
      const marker = await lstat(path.join(current, '.git'));
      if (marker.isSymbolicLink()) return 'unknown';
      return marker.isDirectory() || marker.isFile() ? 'detected' : 'unknown';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return 'unknown';
    }
    const parent = path.dirname(current);
    if (parent === current) return 'not-detected';
    current = parent;
  }
  return 'unknown';
}
