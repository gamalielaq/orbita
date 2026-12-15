import { opendir, realpath, stat } from 'node:fs/promises';
import { win32 as path } from 'node:path';
import type { DirectoryEntry, DirectoryListing } from '../../shared/directory-api.js';
import { TerminalFault } from './windows-shell.cjs';

export async function localDirectory(value: string): Promise<string> {
  try {
    if (!/^[a-z]:[\\/][^:\u0000-\u001f]*$/i.test(value) || value.length > 4096) throw new Error();
    const resolved = await realpath(value);
    if (!/^[a-z]:\\/i.test(resolved) || !(await stat(resolved)).isDirectory()) throw new Error();
    return resolved;
  } catch { throw new TerminalFault('INVALID_CWD', 'No se puede acceder a ese directorio local.'); }
}

export async function listDirectories(value: string | null, search: string): Promise<DirectoryListing> {
  const filter = search.toLocaleLowerCase();
  const matches = (name: string) => name.toLocaleLowerCase().includes(filter);
  if (value === null) {
    const drives = await Promise.all(Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', async letter => {
      const name = `${letter}:\\`;
      return matches(name) && await stat(name).then(item => item.isDirectory(), () => false) ? { path: name, name } : null;
    }));
    return { path: null, parent: null, entries: drives.filter((entry): entry is DirectoryEntry => !!entry), truncated: false };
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
  return { path: directory, parent: directory === path.parse(directory).root ? null : path.dirname(directory),
    entries: entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), truncated };
}
