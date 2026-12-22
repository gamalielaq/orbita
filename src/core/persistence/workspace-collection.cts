import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { replaceWorkspaceFile, validateWorkspace, WorkspaceStore } from './workspace-store.cjs';
import type { WorkspaceCollection, WorkspaceCollectionLoad, WorkspaceEntry, WorkspaceSave, WorkspaceSnapshot } from '../../shared/workspace-api.js';
import { WORKSPACE_ICONS, WORKSPACE_LIMIT } from '../../shared/workspace-api.js';
import type { Settings } from '../../shared/settings-api.js';

export const WORKSPACE_COLLECTION_FILENAME = 'workspaces.json';
const MAX_BYTES = 4 * 1024 * 1024;
const malformed = () => new Error('El catálogo no coincide con el esquema de workspaces.');

function fields(input: unknown, keys: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
    Object.keys(input).some(key => !keys.includes(key) && !optional.includes(key)) || keys.some(key => !Object.hasOwn(input, key))) throw malformed();
  return input as Record<string, unknown>;
}

export function initialWorkspace(layout: WorkspaceSnapshot = {
  schemaVersion: 1, id: 'principal', name: 'Principal', activeId: null, camera: { x: 0, y: 0, scale: 1 }, windows: [], defaultTerminal: { profile: 'auto', cwd: null },
}): WorkspaceCollection {
  return { schemaVersion: 2, activeId: layout.id, workspaces: [{ layout, projectId: null, panel: { mode: 'hidden', width: 320 } }] };
}

export function validateWorkspaceCollection(input: unknown): WorkspaceCollection {
  const data = fields(input, ['schemaVersion', 'activeId', 'workspaces']);
  if (data.schemaVersion !== 2 || typeof data.activeId !== 'string' || !Array.isArray(data.workspaces) || !data.workspaces.length || data.workspaces.length > WORKSPACE_LIMIT) throw malformed();
  const ids = new Set<string>();
  const workspaces = data.workspaces.map((item: unknown): WorkspaceEntry => {
    const data = fields(item, ['layout', 'panel', 'projectId'], ['navigation', 'icon']);
    const icon = WORKSPACE_ICONS.find(item => item === data.icon);
    if (Object.hasOwn(data, 'icon') && !icon) throw malformed();
    const { layout, panel, projectId } = data;
    const snapshot = validateWorkspace(layout);
    const { mode, width } = fields(panel, ['mode', 'width']);
    if (ids.has(snapshot.id) || (mode !== 'hidden' && mode !== 'floating' && mode !== 'docked') ||
      typeof width !== 'number' || !Number.isFinite(width) || width < 0 || width > 640 ||
      (projectId !== null && (typeof projectId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(projectId)))) throw malformed();
    ids.add(snapshot.id);
    let navigation: WorkspaceEntry['navigation'];
    if (Object.hasOwn(data, 'navigation')) {
      const { favorite, lastOpenedAt } = fields(data.navigation, ['favorite', 'lastOpenedAt']);
      if (typeof favorite !== 'boolean' || (lastOpenedAt !== null && (typeof lastOpenedAt !== 'number' ||
        !Number.isSafeInteger(lastOpenedAt) || lastOpenedAt < 0 || lastOpenedAt > 8640000000000000))) throw malformed();
      navigation = { favorite, lastOpenedAt };
    }
    return { layout: snapshot, projectId, panel: { mode, width }, ...(icon ? { icon } : {}), ...(navigation ? { navigation } : {}) };
  });
  if (!ids.has(data.activeId)) throw malformed();
  return { schemaVersion: 2, activeId: data.activeId, workspaces };
}

type FileState = { kind: 'valid'; value: WorkspaceCollection; raw: string } | { kind: 'missing' | 'invalid' | 'future' };
async function inspect(path: string): Promise<FileState> {
  try {
    const handle = await open(path, 'r');
    let raw: string;
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > MAX_BYTES) return { kind: 'invalid' };
      const data = Buffer.alloc(info.size + 1);
      const { bytesRead } = await handle.read(data, 0, data.length, 0);
      if (bytesRead !== info.size) return { kind: 'invalid' };
      raw = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, bytesRead));
    } finally { await handle.close(); }
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'schemaVersion' in parsed && typeof parsed.schemaVersion === 'number' && parsed.schemaVersion > 2) return { kind: 'future' };
    return { kind: 'valid', value: validateWorkspaceCollection(parsed), raw };
  } catch (error) { return { kind: (error as NodeJS.ErrnoException | null)?.code === 'ENOENT' ? 'missing' : 'invalid' }; }
}

async function matchesFile(path: string, expected: string | undefined): Promise<boolean> {
  const current = await inspect(path);
  return expected === undefined ? current.kind === 'missing' : current.kind === 'valid' && current.raw === expected;
}

export class WorkspaceCollectionStore {
  readonly path: string;
  readonly backup: string;
  private pending = Promise.resolve();
  private loaded?: WorkspaceCollectionLoad;
  private raw?: string;
  private legacySnapshot?: string;

  async sourceUnchanged(): Promise<boolean> {
    if (!await matchesFile(this.path, this.raw)) return false;
    if (this.raw !== undefined) return true;
    if ((await inspect(this.backup)).kind !== 'missing') return false;
    const legacy = await new WorkspaceStore(this.directory).load();
    return this.legacySnapshot === JSON.stringify(legacy);
  }

  constructor(private readonly directory: string, private readonly legacyProject: () => Promise<string | null> = async () => null,
    private readonly settings?: () => Promise<Settings>) {
    this.path = join(directory, WORKSPACE_COLLECTION_FILENAME);
    this.backup = `${this.path}.bak`;
  }

  private queue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.pending.then(operation);
    this.pending = result.then(() => {}, () => {});
    return result;
  }

  load(): Promise<WorkspaceCollectionLoad> {
    return this.queue(async () => {
      if (this.loaded) return this.loaded;
      const primary = await inspect(this.path);
      if (primary.kind === 'valid') {
        this.raw = primary.raw;
        return this.loaded = { status: 'ready', value: primary.value };
      }
      if (primary.kind === 'future') return this.loaded = { status: 'blocked', value: null, message: 'El catálogo de workspaces pertenece a una versión más nueva. Se conservó.' };
      const backup = await inspect(this.backup);
      if (backup.kind === 'valid') return this.loaded = { status: 'recovered', value: backup.value, message: 'Se abrió una copia de workspaces en modo de solo lectura.' };
      if (primary.kind !== 'missing' || backup.kind !== 'missing') return this.loaded = { status: 'blocked', value: null, message: 'No se pudo leer el catálogo de workspaces. Los archivos se conservaron.' };
      const legacy = await new WorkspaceStore(this.directory).load();
      if (legacy.status === 'recovered' || legacy.status === 'blocked') {
        return this.loaded = { status: legacy.status, value: legacy.snapshot ? initialWorkspace(legacy.snapshot) : null, message: legacy.message };
      }
      this.legacySnapshot = JSON.stringify(legacy);
      // Keep the v0.1 file intact. The first actual edit writes the collection.
      const initial = initialWorkspace(legacy.status === 'loaded' ? legacy.snapshot : undefined);
      const projectId = await this.legacyProject();
      const entry = { ...initial.workspaces[0], projectId };
      const prefs = legacy.status === 'empty' ? await this.settings?.() : undefined;
      const first = prefs ? { ...entry, panel: { ...entry.panel, width: prefs.workspace.panelWidth },
        layout: { ...entry.layout, defaultTerminal: { cwd: null, profile: prefs.terminal.defaultProfile } } } : entry;
      return this.loaded = { status: 'ready', value: { ...initial, workspaces: [first] } };
    });
  }

  save(input: unknown): Promise<WorkspaceSave> {
    let value: WorkspaceCollection;
    try { value = validateWorkspaceCollection(input); }
    catch { return Promise.resolve({ ok: false, message: malformed().message }); }
    const raw = `${JSON.stringify(value, null, 2)}\n`;
    if (Buffer.byteLength(raw) > MAX_BYTES) return Promise.resolve({ ok: false, message: 'El catálogo supera el tamaño permitido.' });
    return this.queue(async () => {
      if (this.loaded?.status !== 'ready') return { ok: false, message: 'El catálogo de workspaces no está disponible para escritura.' };
      const disk = await inspect(this.path);
      if (this.raw === undefined ? disk.kind !== 'missing' : disk.kind !== 'valid' || disk.raw !== this.raw) {
        return { ok: false, message: 'El catálogo cambió fuera de Órbita. Se conservó el archivo; reinicia para revisarlo.' };
      }
      if (raw === this.raw) return { ok: true };
      if (this.raw === undefined && JSON.stringify(value) === JSON.stringify(this.loaded.value)) return { ok: true };
      const backup = await inspect(this.backup);
      if (backup.kind !== 'valid' && backup.kind !== 'missing') return { ok: false, message: 'La copia del catálogo no es compatible. Se conservó.' };
      try {
        const previous = this.raw;
        const primaryUnchanged = () => matchesFile(this.path, previous);
        if (previous !== undefined) {
          const priorBackup = backup.kind === 'valid' ? backup.raw : undefined;
          await replaceWorkspaceFile(this.backup, previous, undefined,
            async () => await primaryUnchanged() && await matchesFile(this.backup, priorBackup));
        }
        await replaceWorkspaceFile(this.path, raw, undefined,
          async () => await matchesFile(this.backup, previous) && await primaryUnchanged());
      } catch { return { ok: false, message: 'No se pudo guardar el catálogo; se conservó la última versión válida.' }; }
      this.loaded = { status: 'ready', value };
      this.raw = raw;
      return { ok: true };
    });
  }

  drain(): Promise<void> { return this.pending; }
}
