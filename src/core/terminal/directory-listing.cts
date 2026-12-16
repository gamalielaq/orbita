import { opendir, stat, statfs } from 'node:fs/promises';
import { homedir } from 'node:os';
import { win32 as path } from 'node:path';
import type { DirectoryEntry, DirectoryListing } from '../../shared/directory-api.js';
import { inspectLocalDirectory } from '../filesystem/local-directory.cjs';
import { TerminalFault } from './windows-shell.cjs';

export async function localDirectory(value: string): Promise<string> {
  try {
    return (await inspectLocalDirectory(value)).directory;
  } catch { throw new TerminalFault('INVALID_CWD', 'No se puede acceder a ese directorio local.'); }
}

export async function listDirectories(value: string | null, search: string): Promise<DirectoryListing> {
  const filter = search.toLocaleLowerCase();
  const matches = (name: string) => name.toLocaleLowerCase().includes(filter);
  if (value === null) {
    const drives = await Promise.all(Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', async letter => {
      const name = `${letter}:\\`;
      if (!matches(name) || !await stat(name).then(item => item.isDirectory(), () => false)) return null;
      const volume = await statfs(name).catch(() => undefined);
      const entry: DirectoryEntry = { path: name, name, ...(volume ? { freeBytes: volume.bavail * volume.bsize } : {}) };
      return entry;
    }));
    return { path: null, parent: null, home: homedir(), entries: drives.filter((entry): entry is DirectoryEntry => !!entry), truncated: false };
  }
  const directory = await localDirectory(value);
  const entries: DirectoryEntry[] = [];
  let truncated = false;
  try {
    const handle = await opendir(directory);
    for await (const entry of handle) {
      if (!matches(entry.name) || (!entry.isDirectory() && !entry.isSymbolicLink())) continue;
      const child = path.join(directory, entry.name);
      if (entry.isSymbolicLink() && !await localDirectory(child).then(() => true, () => false)) continue;
      if (entries.length >= 400) { truncated = true; break; }
      entries.push({ name: entry.name, path: child });
    }
  } catch { throw new TerminalFault('INVALID_CWD', 'No se pudo listar esa carpeta. Comprueba sus permisos.'); }
  return { path: directory, parent: directory === path.parse(directory).root ? null : path.dirname(directory), home: homedir(),
    entries: entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), truncated };
}
