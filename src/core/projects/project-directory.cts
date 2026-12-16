import { inspectLocalDirectory, type DirectoryIdentity } from '../filesystem/local-directory.cjs';
export type { DirectoryIdentity } from '../filesystem/local-directory.cjs';
import type { Project, ProjectObservation } from '../../shared/project-api.js';
import { detectGit } from './git-detector.cjs';
import { directoryText, ProjectFault } from './project-validation.cjs';

export async function inspectDirectory(input: string): Promise<DirectoryIdentity> {
  directoryText(input);
  return inspectLocalDirectory(input, true);
}
export async function requireDirectory(input: string): Promise<DirectoryIdentity> {
  try { return await inspectDirectory(input); }
  catch { throw new ProjectFault('DIRECTORY_UNAVAILABLE', 'No se puede acceder a ese directorio local. Selecciona una ubicación disponible.'); }
}
export const identityKey = (identity: DirectoryIdentity): string | null => identity.inode === 0n ? null : `${identity.device}:${identity.inode}`;
export function sameDirectory(a: DirectoryIdentity, b: DirectoryIdentity): boolean {
  return a.directory === b.directory || a.inode !== 0n && b.inode !== 0n && a.inode === b.inode && a.device === b.device;
}
export async function observeProject(project: Project): Promise<ProjectObservation> {
  try {
    const identity = await inspectDirectory(project.directory);
    if (project.directoryIdentity && project.directoryIdentity !== identityKey(identity)) return { id: project.id, availability: 'replaced', git: 'unknown' };
    return { id: project.id, availability: 'available', git: await detectGit(identity.directory) };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const availability = code === 'ENOENT' ? 'missing' : code === 'ENOTDIR' ? 'not-directory' : code === 'EACCES' || code === 'EPERM' ? 'inaccessible' : 'unknown';
    return { id: project.id, availability, git: 'unknown' };
  }
}
