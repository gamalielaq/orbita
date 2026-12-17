import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { replaceWorkspaceFile } from '../persistence/workspace-store.cjs';
import { isCustomProfile, type CustomProfile, type CustomProfileId, type ProfileCatalog, type ProfileEdit, type ProfileState } from '../../shared/terminal-profiles.js';
import { detectWindowsShells, resolveProfileExecutable, resolveTerminalDirectory, TerminalFault } from './windows-shell.cjs';

const invalid = () => new Error('Los datos del perfil no son válidos.');
const limit = 512 * 1024;
function fields(input: unknown, keys: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))) throw invalid();
  return input as Record<string, unknown>;
}
const pathPattern = /^[a-z]:[\\/][^:\x00-\x1f\x7f]*$/i;
function definition(name: unknown, args: unknown, directory: unknown): Pick<CustomProfile, 'name' | 'args' | 'directory'> {
  if (typeof name !== 'string' || !name.trim() || name.length > 120 || /[\x00-\x1f\x7f]/.test(name) || !Array.isArray(args) || args.length > 32 ||
      args.some(arg => typeof arg !== 'string' || arg.length > 1024 || /[\x00-\x1f\x7f]/.test(arg))) throw invalid();
  const kind = (directory as { kind?: unknown } | null)?.kind;
  if (kind === 'fixed') {
    const { path } = fields(directory, ['kind', 'path']);
    if (typeof path !== 'string' || path.length > 4096 || !pathPattern.test(path)) throw invalid();
    return { name: name.trim(), args, directory: { kind, path } };
  }
  fields(directory, ['kind']);
  if (kind !== 'home' && kind !== 'project' && kind !== 'selected') throw invalid();
  return { name: name.trim(), args, directory: { kind } };
}
export function validateEdit(input: unknown): ProfileEdit {
  const data = fields(input, ['id', 'revision', 'selection', 'name', 'args', 'directory']);
  if (data.id !== null && !isCustomProfile(data.id) || typeof data.revision !== 'number' || !Number.isSafeInteger(data.revision) || data.revision < 0 ||
      data.selection !== null && (typeof data.selection !== 'string' || !/^[a-f0-9-]{36}$/.test(data.selection))) throw invalid();
  return { id: data.id, revision: data.revision, selection: data.selection, ...definition(data.name, data.args, data.directory) };
}
function readCatalog(input: unknown): ProfileCatalog {
  const data = fields(input, ['schemaVersion', 'revision', 'profiles']);
  if (data.schemaVersion !== 1 || typeof data.revision !== 'number' || !Number.isSafeInteger(data.revision) || data.revision < 0 || !Array.isArray(data.profiles) || data.profiles.length > 24) throw invalid();
  const profiles: CustomProfile[] = data.profiles.map((item: unknown) => {
    const { id, name, executable, args, directory } = fields(item, ['id', 'name', 'executable', 'args', 'directory']);
    if (!isCustomProfile(id) || typeof executable !== 'string' || executable.length > 4096 || !pathPattern.test(executable) || !/\.exe$/i.test(executable)) throw invalid();
    return { id, executable, ...definition(name, args, directory) };
  });
  if (new Set(profiles.map(profile => profile.id)).size !== profiles.length) throw invalid();
  return { schemaVersion: 1, revision: data.revision, profiles };
}
const empty: ProfileCatalog = { schemaVersion: 1, revision: 0, profiles: [] };
type Disk = { kind: 'valid'; raw: string; catalog: ProfileCatalog } | { kind: 'missing' | 'bad' | 'version' };
async function inspect(path: string): Promise<Disk> {
  try {
    const handle = await open(path, 'r');
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > limit) return { kind: 'bad' };
      const buffer = Buffer.alloc(info.size + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== info.size) return { kind: 'bad' };
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead));
      const input: unknown = JSON.parse(raw);
      if (input && typeof input === 'object' && 'schemaVersion' in input && input.schemaVersion !== 1) return { kind: 'version' };
      return { kind: 'valid', catalog: readCatalog(input), raw };
    } finally { await handle.close(); }
  } catch (error) { return { kind: (error as NodeJS.ErrnoException | null)?.code === 'ENOENT' ? 'missing' : 'bad' }; }
}

export class TerminalProfileCatalog {
  private readonly path: string;
  private readonly backup: string;
  private catalog = empty;
  private baseline: string | null | undefined;
  private message = '';
  private pending: Promise<unknown>;

  constructor(directory: string) {
    this.path = join(directory, 'terminal-profiles.json');
    this.backup = `${this.path}.bak`;
    this.pending = this.load();
  }

  private async load(): Promise<void> {
    const disk = await inspect(this.path);
    if (disk.kind === 'valid') { this.baseline = disk.raw; this.catalog = disk.catalog; return; }
    const backup = disk.kind === 'version' ? null : await inspect(this.backup);
    if (disk.kind === 'missing' && backup?.kind === 'missing') { this.baseline = null; return; }
    if (backup?.kind === 'valid') this.catalog = backup.catalog;
    this.message = backup?.kind === 'valid' ? 'Perfiles recuperados en solo lectura.' : 'El catálogo de perfiles no se puede leer; no se modificó.';
  }

  private queue<T>(run: () => Promise<T>): Promise<T> {
    const next = this.pending.then(run);
    this.pending = next.then(() => {}, () => {});
    return next;
  }

  async list(): Promise<ProfileState> {
    await this.pending;
    const catalog = this.catalog;
    const builtin = [...(await detectWindowsShells()).keys()];
    const custom = await Promise.all(catalog.profiles.map(async profile => {
      try { await resolveProfileExecutable(profile.executable); return profile.id; } catch { return null; }
    }));
    return { catalog, writable: this.baseline !== undefined, message: this.message, available: [...builtin, ...custom.filter(id => id !== null)] };
  }

  private async commit(profiles: readonly CustomProfile[], revision: number, current: () => boolean): Promise<void> {
    if (!current() || this.baseline === undefined) throw new Error('El catálogo no admite escritura.');
    if (revision !== this.catalog.revision) throw new Error('Los perfiles cambiaron. Actualiza la lista antes de editar.');
    const catalog = readCatalog({ schemaVersion: 1, revision: revision + 1, profiles });
    const raw = `${JSON.stringify(catalog, null, 2)}\n`;
    const disk = await inspect(this.path);
    if (Buffer.byteLength(raw) > limit) throw invalid();
    if (this.baseline === null ? disk.kind !== 'missing' : disk.kind !== 'valid' || disk.raw !== this.baseline) throw new Error('El catálogo cambió en disco. Reinicia para revisarlo.');
    const backup = await inspect(this.backup);
    if (backup.kind !== 'valid' && backup.kind !== 'missing') throw new Error('La copia de perfiles no es compatible; se conservó.');
    if (this.baseline !== null) await replaceWorkspaceFile(this.backup, this.baseline, current);
    await replaceWorkspaceFile(this.path, raw, current);
    this.baseline = raw;
    this.catalog = catalog;
  }

  save(edit: ProfileEdit, selected: string | undefined, current: () => boolean): Promise<void> {
    return this.queue(async () => {
      const old = this.catalog.profiles.find(profile => profile.id === edit.id);
      if ((edit.id && !old) || (!edit.id && !selected)) throw invalid();
      const executable = await resolveProfileExecutable(selected ?? old!.executable);
      const directory = edit.directory.kind === 'fixed' ? { kind: 'fixed' as const, path: await resolveTerminalDirectory(edit.directory.path) } : edit.directory;
      const profile: CustomProfile = { id: old?.id ?? `custom:${randomUUID()}`, name: edit.name, executable, args: edit.args, directory };
      await this.commit(old ? this.catalog.profiles.map(item => item.id === old.id ? profile : item) : [...this.catalog.profiles, profile], edit.revision, current);
    });
  }

  remove(id: CustomProfileId, revision: number, current: () => boolean): Promise<void> {
    return this.queue(async () => {
      if (!this.catalog.profiles.some(profile => profile.id === id)) throw invalid();
      await this.commit(this.catalog.profiles.filter(profile => profile.id !== id), revision, current);
    });
  }

  async resolve(id: CustomProfileId, cwd?: string, project = false, resumeDirectory = false) {
    await this.pending;
    const profile = this.catalog.profiles.find(item => item.id === id);
    if (!profile) throw new TerminalFault('SHELL_UNAVAILABLE', 'El perfil personalizado no existe. Elige otro para reintentar.');
    const policy = profile.directory;
    const explicit = project || resumeDirectory;
    if (!explicit && policy.kind === 'project') throw new TerminalFault('INVALID_CWD', 'Este perfil necesita un proyecto o worktree seleccionado.');
    if ((explicit || policy.kind === 'selected') && !cwd) throw new TerminalFault('INVALID_CWD', 'Selecciona un directorio para este perfil.');
    const directory = await resolveTerminalDirectory(explicit || policy.kind === 'selected' ? cwd : policy.kind === 'fixed' ? policy.path : undefined);
    return { profile: profile.id, name: profile.name, cwd: directory, executable: await resolveProfileExecutable(profile.executable), args: [...profile.args] };
  }

  async drain(): Promise<void> { await this.pending; }
}
