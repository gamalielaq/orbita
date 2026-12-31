import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { SavedPane, SavedTerminal, SavedWindow, WorkspaceLoad, WorkspaceSave, WorkspaceSnapshot } from '../../shared/workspace-api.js';
import { PANE_MAX_DEPTH, PANE_RATIO_LIMITS, WORKSPACE_MAX_BYTES, WORKSPACE_PANE_LIMIT, WORKSPACE_WINDOW_LIMIT } from '../../shared/workspace-api.js';
import { isBuiltinProfile, isCustomProfile } from '../../shared/terminal-profiles.js';
import { isAgentId } from '../../shared/agent-api.js';

export const WORKSPACE_FILENAME = 'workspace.json';
const invalid = () => new Error('El layout no coincide con el esquema de Órbita.');

function fields(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== keys.length ||
      keys.some(key => !Object.hasOwn(input, key))) throw invalid();
  return input as Record<string, unknown>;
}
function text(input: unknown, max: number): string {
  if (typeof input !== 'string' || !input.trim() || input.length > max || /[\u0000-\u001f]/.test(input)) throw invalid();
  return input;
}
function number(input: unknown, min: number, max: number): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || input < min || input > max) throw invalid();
  return input;
}
function terminal(input: unknown, agentAllowed = false): SavedTerminal {
  const hasAgent = agentAllowed && !!input && typeof input === 'object' && Object.hasOwn(input, 'agent');
  const { profile, cwd, agent } = fields(input, hasAgent ? ['profile', 'cwd', 'agent'] : ['profile', 'cwd']);
  if (profile !== 'auto' && !isBuiltinProfile(profile) && !isCustomProfile(profile)) throw invalid();
  const directory = cwd === null ? null : text(cwd, 4096);
  if (directory && !/^[A-Za-z]:[\\/]/.test(directory)) throw invalid();
  if (hasAgent && !isAgentId(agent)) throw invalid();
  return { profile, cwd: directory, ...(isAgentId(agent) ? { agent } : {}) };
}

export function validateWorkspace(input: unknown): WorkspaceSnapshot {
  const data = fields(input, ['schemaVersion', 'id', 'name', 'camera', 'activeId', 'defaultTerminal', 'windows']);
  if (data.schemaVersion !== 1 || !Array.isArray(data.windows) || data.windows.length > WORKSPACE_WINDOW_LIMIT) throw invalid();
  const camera = fields(data.camera, ['x', 'y', 'scale']);
  const paneIds = new Set<string>();
  const leafOwners = new Map<string, string>();
  let leafCount = 0;
  const pane = (input: unknown, owner: string, depth = 0): SavedPane => {
    if (depth > PANE_MAX_DEPTH) throw invalid();
    const value = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    if (value.kind === 'terminal') {
      const leaf = fields(input, ['kind', 'id', 'terminal']);
      const id = text(leaf.id, 64);
      if (!/^[a-zA-Z0-9_-]+$/.test(id) || paneIds.has(id) || ++leafCount > WORKSPACE_PANE_LIMIT) throw invalid();
      paneIds.add(id); leafOwners.set(id, owner);
      return { kind: 'terminal', id, terminal: terminal(leaf.terminal, true) };
    }
    const branch = fields(input, ['kind', 'id', 'axis', 'ratio', 'first', 'second']);
    const id = text(branch.id, 64);
    if (branch.kind !== 'split' || !/^[a-zA-Z0-9_-]+$/.test(id) || paneIds.has(id) ||
      (branch.axis !== 'vertical' && branch.axis !== 'horizontal')) throw invalid();
    paneIds.add(id);
    return { kind: 'split', id, axis: branch.axis, ratio: number(branch.ratio, PANE_RATIO_LIMITS.min, PANE_RATIO_LIMITS.max),
      first: pane(branch.first, owner, depth + 1), second: pane(branch.second, owner, depth + 1) };
  };
  const windows: SavedWindow[] = data.windows.map((value: unknown) => {
    const hasPanes = !!value && typeof value === 'object' && Object.hasOwn(value, 'panes');
    const hasActivePane = !!value && typeof value === 'object' && Object.hasOwn(value, 'activePaneId');
    const entry = fields(value, ['id', 'kind', 'title', 'x', 'y', 'width', 'height', 'order', 'terminal',
      ...(hasPanes ? ['panes'] : []), ...(hasActivePane ? ['activePaneId'] : [])]);
    const order = number(entry.order, 1, (data.windows as unknown[]).length);
    const id = text(entry.id, 64);
    if (entry.kind !== 'terminal' || !Number.isInteger(order) || !/^[a-zA-Z0-9_-]+$/.test(id)) throw invalid();
    const savedTerminal = terminal(entry.terminal, true);
    const panes = pane(hasPanes ? entry.panes : { kind: 'terminal', id, terminal: savedTerminal }, id);
    const activePaneId = hasActivePane ? text(entry.activePaneId, 64) : undefined;
    if (activePaneId !== undefined && leafOwners.get(activePaneId) !== id) throw invalid();
    return { id, kind: 'terminal', title: text(entry.title, 160), x: number(entry.x, -1e8, 1e8), y: number(entry.y, -1e8, 1e8),
      width: number(entry.width, 200, 1e6), height: number(entry.height, 145, 1e6), order, terminal: savedTerminal,
      ...(hasPanes ? { panes } : {}), ...(activePaneId !== undefined ? { activePaneId } : {}) };
  });
  const activeId = data.activeId === null ? null : text(data.activeId, 64);
  const ids = new Set(windows.map(window => window.id));
  if (ids.size !== windows.length || new Set(windows.map(window => window.order)).size !== windows.length || (activeId && !ids.has(activeId)) ||
    [...paneIds].some(id => ids.has(id) && leafOwners.get(id) !== id)) throw invalid();
  return { schemaVersion: 1, id: text(data.id, 64), name: text(data.name, 120), activeId,
    camera: { x: number(camera.x, -1e9, 1e9), y: number(camera.y, -1e9, 1e9), scale: number(camera.scale, 0.1, 4) },
    defaultTerminal: terminal(data.defaultTerminal), windows };
}

type DiskFile = { status: 'valid'; snapshot: WorkspaceSnapshot } | { status: 'missing' | 'corrupt' | 'version' | 'unreadable' };
const code = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code;
const serialize = (snapshot: WorkspaceSnapshot) => JSON.stringify(snapshot, null, 2) + '\n';

async function inspect(path: string): Promise<DiskFile> {
  try {
    const file = await open(path, 'r');
    try {
      const info = await file.stat();
      if (!info.isFile()) return { status: 'unreadable' };
      const buffer = Buffer.alloc(Math.min(info.size + 1, WORKSPACE_MAX_BYTES + 1));
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      if (bytesRead > WORKSPACE_MAX_BYTES || bytesRead !== info.size) return { status: 'corrupt' };
      try {
        const parsed: unknown = JSON.parse(buffer.toString('utf8', 0, bytesRead));
        if (parsed && typeof parsed === 'object' && 'schemaVersion' in parsed && typeof parsed.schemaVersion === 'number' && parsed.schemaVersion !== 1) return { status: 'version' };
        return { status: 'valid', snapshot: validateWorkspace(parsed) };
      } catch { return { status: 'corrupt' }; }
    } finally { await file.close(); }
  } catch (error) { return { status: code(error) === 'ENOENT' ? 'missing' : 'unreadable' }; }
}

export async function replaceWorkspaceFile(path: string, contents: string, authorized: () => boolean = () => true,
  unchanged?: () => Promise<boolean>): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx', 0o600);
    try { await handle.writeFile(contents, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    // Retry only a guarded rename. A Windows reader may temporarily deny delete sharing.
    const backoff = [20, 40, 80, 160];
    for (let attempt = 0; ; attempt++) {
      if (unchanged && !await unchanged()) throw new Error('El archivo cambió durante el guardado.');
      if (!authorized()) throw new Error('La solicitud ya no está autorizada.');
      try {
        await rename(temporary, path);
        break;
      } catch (error) {
        const { code, syscall } = error as NodeJS.ErrnoException;
        const contention = code === 'EBUSY' || (process.platform === 'win32' && code === 'EPERM');
        if (!unchanged || syscall !== 'rename' || !contention || attempt >= backoff.length) throw error;
        await delay(backoff[attempt]);
      }
    }
  } finally { await unlink(temporary).catch(() => {}); }
}

export class WorkspaceStore {
  readonly path: string;
  readonly backup: string;
  private pending = Promise.resolve();

  constructor(directory: string) {
    this.path = join(directory, WORKSPACE_FILENAME);
    this.backup = `${this.path}.bak`;
  }

  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const result = this.pending.then(run);
    this.pending = result.then(() => {}, () => {});
    return result;
  }

  load(): Promise<WorkspaceLoad> {
    return this.enqueue(async () => {
      const primary = await inspect(this.path);
      if (primary.status === 'valid') return { status: 'loaded', snapshot: primary.snapshot };
      if (primary.status === 'version') return { status: 'blocked', snapshot: null, message: 'La versión del workspace no es compatible. El archivo se conservó.' };
      const backup = await inspect(this.backup);
      if (primary.status === 'missing' && backup.status === 'missing') return { status: 'empty' };
      if (primary.status === 'missing' && backup.status === 'valid') return { status: 'loaded', snapshot: backup.snapshot };
      if (backup.status === 'valid') return { status: 'recovered', snapshot: backup.snapshot, message: 'Copia recuperada en modo de solo lectura. El archivo original se conservó.' };
      return { status: 'blocked', snapshot: null, message: 'No se pudo leer un workspace válido. Se conservaron los archivos.' };
    });
  }

  save(input: unknown): Promise<WorkspaceSave> {
    let snapshot: WorkspaceSnapshot;
    try { snapshot = validateWorkspace(input); }
    catch { return Promise.resolve({ ok: false, message: 'El layout no coincide con el esquema de Órbita.' }); }
    const json = serialize(snapshot);
    if (Buffer.byteLength(json) > WORKSPACE_MAX_BYTES) return Promise.resolve({ ok: false, message: 'El workspace supera el tamaño permitido.' });
    return this.enqueue(async () => {
      try {
        const primary = await inspect(this.path);
        if (primary.status !== 'valid' && primary.status !== 'missing') return { ok: false, message: 'El archivo de workspace está dañado o es incompatible. Se conservó.' };
        if (primary.status === 'valid' && serialize(primary.snapshot) === json) return { ok: true };
        const backup = await inspect(this.backup);
        if (backup.status !== 'missing' && backup.status !== 'valid') return { ok: false, message: 'La copia del workspace no es legible o compatible. Se conservó.' };
        if (primary.status === 'valid') await replaceWorkspaceFile(this.backup, serialize(primary.snapshot));
        await replaceWorkspaceFile(this.path, json);
        return { ok: true };
      } catch { return { ok: false, message: 'No se pudo guardar el workspace. Se conservó la última versión válida.' }; }
    });
  }

  drain(): Promise<void> { return this.pending; }
}
