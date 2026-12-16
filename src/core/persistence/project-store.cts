import { randomUUID } from 'node:crypto';
import { open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProjectCatalog, ProjectState } from '../../shared/project-api.js';
import { emptyCatalog, ProjectFault, validateCatalog } from '../projects/project-validation.cjs';

export const PROJECTS_FILENAME = 'projects.json';
const MAX_BYTES = 1024 * 1024;
const json = (catalog: ProjectCatalog): string => JSON.stringify(catalog, null, 2) + '\n';
type Disk = { kind: 'valid'; catalog: ProjectCatalog } | { kind: 'missing' | 'invalid' | 'version' | 'unreadable' };
async function inspect(path: string): Promise<Disk> {
  try {
    const file = await open(path, 'r');
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > MAX_BYTES) return { kind: 'invalid' };
      const buffer = Buffer.alloc(Math.min(info.size + 1, MAX_BYTES + 1));
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== info.size) return { kind: 'invalid' };
      try {
        const input: unknown = JSON.parse(buffer.toString('utf8', 0, bytesRead));
        if (input && typeof input === 'object' && 'schemaVersion' in input && input.schemaVersion !== 1) return { kind: 'version' };
        return { kind: 'valid', catalog: validateCatalog(input) };
      } catch { return { kind: 'invalid' }; }
    } finally { await file.close(); }
  } catch (error) { return { kind: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable' }; }
}
async function replace(path: string, contents: string, authorized: () => boolean): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(contents, 'utf8'); await file.sync(); } finally { await file.close(); }
    if (!authorized()) throw new ProjectFault('NOT_AUTHORIZED', 'El documento ya no está autorizado.');
    await rename(temporary, path);
  } finally { await unlink(temporary).catch(() => {}); }
}

// Core-only persistence. Never receives a path within a registered project.
export class ProjectStore {
  readonly path: string;
  readonly backup: string;
  private pending = Promise.resolve();
  private baseline: string | null | undefined;
  constructor(directory: string) { this.path = join(directory, PROJECTS_FILENAME); this.backup = `${this.path}.bak`; }
  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const result = this.pending.then(run);
    this.pending = result.then(() => {}, () => {});
    return result;
  }
  load(): Promise<Pick<ProjectState, 'catalog' | 'storage' | 'message'>> {
    return this.enqueue(async () => {
      const primary = await inspect(this.path);
      if (primary.kind === 'valid') {
        this.baseline = json(primary.catalog);
        return { catalog: primary.catalog, storage: 'ready', message: '' };
      }
      if (primary.kind === 'version') return { catalog: emptyCatalog(), storage: 'blocked', message: 'Versión de proyectos incompatible. Se conservó el archivo.' };
      const backup = await inspect(this.backup);
      if (primary.kind === 'missing' && backup.kind === 'missing') {
        this.baseline = null;
        return { catalog: emptyCatalog(), storage: 'ready', message: '' };
      }
      if (backup.kind === 'valid') return { catalog: backup.catalog, storage: 'readonly', message: 'Registro recuperado en solo lectura. Se conservaron los archivos.' };
      return { catalog: emptyCatalog(), storage: 'blocked', message: 'No se pudo leer el registro. Se conservaron los archivos.' };
    });
  }
  save(input: unknown, authorized: () => boolean = () => true): Promise<void> {
    const catalog = validateCatalog(input);
    const contents = json(catalog);
    if (Buffer.byteLength(contents) > MAX_BYTES) return Promise.reject(new ProjectFault('LIMIT', 'El registro supera 1 MiB.'));
    return this.enqueue(async () => {
      if (!authorized()) throw new ProjectFault('NOT_AUTHORIZED', 'El documento ya no está autorizado.');
      const primary = await inspect(this.path);
      const current = primary.kind === 'valid' ? json(primary.catalog) : primary.kind === 'missing' ? null : undefined;
      if (this.baseline === undefined || current === undefined) throw new ProjectFault('READ_ONLY', 'El registro no admite escritura segura.');
      if (current !== this.baseline) throw new ProjectFault('CONFLICT', 'El registro cambió en disco. Reinicia para revisarlo; no se sobrescribió.');
      const backup = await inspect(this.backup);
      if (backup.kind !== 'valid' && backup.kind !== 'missing') throw new ProjectFault('READ_ONLY', 'La copia del registro no es válida. Se conservó.');
      try {
        if (current !== null) await replace(this.backup, current, authorized);
        await replace(this.path, contents, authorized);
        this.baseline = contents;
      } catch (error) {
        if (error instanceof ProjectFault) throw error;
        throw new ProjectFault('IO_FAILURE', 'No se pudo guardar el registro. Se conservó la última versión válida.');
      }
    });
  }
  drain(): Promise<void> { return this.pending; }
}
