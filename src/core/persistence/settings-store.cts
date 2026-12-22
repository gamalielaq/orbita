import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, SETTINGS_LIMITS, type Settings, type SettingsState } from '../../shared/settings-api.js';
import { isBuiltinProfile, isCustomProfile } from '../../shared/terminal-profiles.js';
import { replaceWorkspaceFile } from './workspace-store.cjs';

const invalid = () => new Error('Las preferencias contienen valores no válidos.');
function fields(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))) throw invalid();
  return input as Record<string, unknown>;
}
function bounded(value: unknown, [minimum, maximum]: readonly [number, number]): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) throw invalid();
  return value;
}
export function validateSettings(input: unknown): Settings {
  const { schemaVersion, appearance, workspace, terminal } = fields(input, ['schemaVersion', 'appearance', 'workspace', 'terminal']);
  const { theme } = fields(appearance, ['theme']);
  const optional = ['favoriteProjects', 'recentProjects'].filter(key => !!workspace && Object.hasOwn(workspace, key));
  const { grid, panelWidth, startupId, favoriteProjects, recentProjects } = fields(workspace,
    ['grid', 'panelWidth', 'startupId', ...optional]);
  for (const key of optional) {
    const ids = key === 'favoriteProjects' ? favoriteProjects : recentProjects;
    if (!Array.isArray(ids) || ids.length > (key === 'favoriteProjects' ? 256 : 10) ||
        new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))) throw invalid();
  }
  const { fontSize, scrollback, defaultProfile } = fields(terminal, ['fontSize', 'scrollback', 'defaultProfile']);
  if (schemaVersion !== 1 || (theme !== 'dark' && theme !== 'light' && theme !== 'system') || typeof grid !== 'boolean' ||
      (startupId !== null && (typeof startupId !== 'string' || !startupId.trim() || startupId.length > 64 || /[\x00-\x1f]/.test(startupId))) ||
      (defaultProfile !== 'auto' && !isBuiltinProfile(defaultProfile) && !isCustomProfile(defaultProfile))) throw invalid();
  return { schemaVersion: 1, appearance: { theme }, workspace: { grid, panelWidth: bounded(panelWidth, SETTINGS_LIMITS.panelWidth), startupId,
    ...(Array.isArray(recentProjects) ? { recentProjects } : {}),
    ...(Array.isArray(favoriteProjects) ? { favoriteProjects } : {}) },
    terminal: { fontSize: bounded(fontSize, SETTINGS_LIMITS.fontSize), scrollback: bounded(scrollback, SETTINGS_LIMITS.scrollback), defaultProfile } };
}
type Disk = { kind: 'valid'; settings: Settings; raw: string } | { kind: 'missing' | 'invalid' | 'version' };
async function inspect(path: string): Promise<Disk> {
  try {
    const handle = await open(path, 'r');
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > 16384) return { kind: 'invalid' };
      const buffer = Buffer.alloc(info.size + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== info.size) return { kind: 'invalid' };
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead));
      const value: unknown = JSON.parse(raw);
      if (value && typeof value === 'object' && 'schemaVersion' in value && typeof value.schemaVersion === 'number' && value.schemaVersion !== 1) return { kind: 'version' };
      return { kind: 'valid', settings: validateSettings(value), raw };
    } finally { await handle.close(); }
  } catch (error) { return { kind: (error as NodeJS.ErrnoException | null)?.code === 'ENOENT' ? 'missing' : 'invalid' }; }
}

export class SettingsStore {
  private readonly path: string;
  private readonly backup: string;
  private pending: Promise<unknown>;
  private baseline: string | null | undefined;
  private settings = DEFAULT_SETTINGS;
  private message = '';
  constructor(directory: string) { this.path = join(directory, 'settings.json'); this.backup = `${this.path}.bak`; this.pending = this.load(); }
  private async load(): Promise<void> {
    const disk = await inspect(this.path);
    if (disk.kind === 'valid') { this.baseline = disk.raw; this.settings = disk.settings; return; }
    const backup = disk.kind === 'version' ? undefined : await inspect(this.backup);
    if (disk.kind === 'missing' && backup?.kind === 'missing') { this.baseline = null; return; }
    if (backup?.kind === 'valid') {
      this.settings = backup.settings;
      this.message = 'Preferencias recuperadas en solo lectura.';
    } else this.message = 'No se pudieron cargar las preferencias. Se conservaron los archivos.';
  }
  private state(): SettingsState { return { settings: this.settings, writable: this.baseline !== undefined, message: this.message }; }
  async read(): Promise<SettingsState> { await this.pending; return this.state(); }
  save(input: unknown, current: () => boolean): Promise<SettingsState> {
    const settings = validateSettings(input);
    const raw = JSON.stringify(settings, null, 2) + '\n';
    const result = this.pending.then(async () => {
      if (this.baseline === undefined || !current()) throw new Error('Las preferencias no admiten escritura.');
      const disk = await inspect(this.path);
      if (this.baseline === null ? disk.kind !== 'missing' : disk.kind !== 'valid' || disk.raw !== this.baseline) throw new Error('Las preferencias cambiaron en disco. Reinicia para revisarlas.');
      if (raw === this.baseline) return this.state();
      const backup = await inspect(this.backup);
      if (backup.kind !== 'valid' && backup.kind !== 'missing') throw new Error('El respaldo de preferencias no es compatible. Se conservó.');
      if (this.baseline !== null) await replaceWorkspaceFile(this.backup, this.baseline, current);
      await replaceWorkspaceFile(this.path, raw, current);
      this.settings = settings;
      this.baseline = raw;
      return this.state();
    });
    this.pending = result.then(() => {}, () => {});
    return result;
  }
  async drain(): Promise<void> { await this.pending; }
}
