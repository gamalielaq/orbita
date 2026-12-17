import { open, realpath, stat } from 'node:fs/promises';
import { basename, delimiter, dirname, join, relative, sep } from 'node:path';
import { AGENTS, isAgentId, type AgentCatalog, type AgentId } from '../../shared/agent-api.js';
import { isBuiltinProfile, isCustomProfile, type ProfileId } from '../../shared/terminal-profiles.js';
import { replaceWorkspaceFile } from '../persistence/workspace-store.cjs';
import { TerminalFault } from './windows-shell.cjs';

const npmEntries: Record<AgentId, readonly (readonly [string, string])[]> = {
  opencode: [['opencode-ai', 'bin/opencode']],
  codex: [['@openai/codex', 'bin/codex.js']],
  pi: [['@earendil-works/pi-coding-agent', 'dist/bundle/cli.js'], ['@mariozechner/pi-coding-agent', 'dist/cli.js']],
};
const local = (path: string) => path.length <= 4096 && /^[a-z]:[\\/][^:\x00-\x1f\x7f]*$/i.test(path);
const pathEntries = (path: string) => [...new Set(path.split(delimiter).map(value => value.trim().replace(/^"(.*)"$/, '$1')).filter(local))].slice(0, 128);
const within = (root: string, file: string) => { const path = relative(root, file); return path && !path.startsWith(`..${sep}`) && path !== '..' && !local(path); };
async function resolveFile(path: string): Promise<string | null> {
  if (!local(path)) return null;
  try { const file = await realpath(path); return local(file) && (await stat(file)).isFile() ? file : null; }
  catch { return null; }
}
async function boundedJson(path: string, limit: number): Promise<{ raw: string; value: unknown }> {
  const handle = await open(path, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > limit) throw new Error('Archivo no válido');
    const data = Buffer.alloc(info.size + 1);
    const { bytesRead } = await handle.read(data, 0, data.length, 0);
    if (bytesRead !== info.size) throw new Error('Archivo no válido');
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, bytesRead));
    return { raw, value: JSON.parse(raw) as unknown };
  } finally { await handle.close(); }
}

interface Invocation { readonly executable: string; readonly args: string[]; readonly mode: 'exe' | 'npm' }
export async function resolveAgentInvocation(id: AgentId, configured?: string, path = process.env.PATH ?? ''): Promise<Invocation | null> {
  const dirs = pathEntries(path);
  const candidates = configured ? [configured] : dirs.flatMap(dir => ['exe', 'cmd', 'ps1'].map(ext => join(dir, `${id}.${ext}`)));
  for (const candidate of candidates) {
    const file = await resolveFile(candidate);
    if (!file) continue;
    if (/\.exe$/i.test(candidate) && /\.exe$/i.test(file) && !/^(?:cmd|command)\.exe$/i.test(basename(file))) return { executable: file, args: [], mode: 'exe' };
    if (!new RegExp(`^${id}\\.(cmd|ps1)$`, 'i').test(basename(candidate)) || !/\.(cmd|ps1)$/i.test(file)) continue;
    // Do not parse or run the wrapper. Only recognize supported package layouts adjacent to it.
    for (const [packageName, bin] of npmEntries[id]) {
      const modulePath = join(dirname(file), 'node_modules', packageName);
      const entry = await resolveFile(join(modulePath, bin));
      if (!entry) continue;
      try {
        const root = await realpath(modulePath);
        if (!within(root, entry)) continue;
        const { value } = await boundedJson(join(root, 'package.json'), 128 * 1024);
        const manifest = value as { name?: unknown; bin?: unknown } | null;
        const manifestBin = typeof manifest?.bin === 'string' ? manifest.bin : (manifest?.bin as Record<string, unknown> | null)?.[id];
        if (manifest?.name !== packageName || typeof manifestBin !== 'string' || manifestBin.replace(/^\.\//, '') !== bin) continue;
      } catch { continue; }
      for (const dir of [dirname(file), ...dirs]) {
        const node = await resolveFile(join(dir, 'node.exe'));
        if (node && /^node\.exe$/i.test(basename(node))) return { executable: node, args: [entry], mode: 'npm' };
      }
    }
  }
  return null;
}

interface AgentSettings { schemaVersion: 1; paths: Partial<Record<AgentId, string>>; agent: AgentId; profile: ProfileId | 'auto' | null }
const defaults: AgentSettings = { schemaVersion: 1, paths: {}, agent: 'opencode', profile: null };
function validate(value: unknown): AgentSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 4) throw new Error('Configuración no válida');
  const { schemaVersion, paths, agent, profile } = value as Record<string, unknown>;
  if (schemaVersion !== 1 || !isAgentId(agent) || !(profile === null || profile === 'auto' || isBuiltinProfile(profile) || isCustomProfile(profile)) || !paths || typeof paths !== 'object' || Array.isArray(paths)) throw new Error('Configuración no válida');
  const entries = Object.entries(paths);
  if (entries.some(([id, path]) => !isAgentId(id) || typeof path !== 'string' || !local(path) || !/\.(exe|cmd|ps1)$/i.test(path))) throw new Error('Configuración no válida');
  return { schemaVersion: 1, paths: Object.fromEntries(entries), agent, profile };
}

export class AgentLauncher {
  private readonly path: string;
  private settings = defaults;
  private raw: string | null | undefined;
  private pending: Promise<unknown>;
  constructor(directory: string) { this.path = join(directory, 'terminal-agents.json'); this.pending = this.load(); }
  private async load() {
    try { const found = await boundedJson(this.path, 64 * 1024); this.settings = validate(found.value); this.raw = found.raw; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') this.raw = null; }
  }
  async list(): Promise<AgentCatalog> {
    await this.pending;
    const settings = this.settings;
    const agents = await Promise.all((Object.keys(AGENTS) as AgentId[]).map(async id => {
      const configured = settings.paths[id]; const found = await resolveAgentInvocation(id, configured);
      return { id, configured: configured ?? null, available: !!found, mode: found?.mode };
    }));
    return { agents, writable: this.raw !== undefined, preferredAgent: settings.agent, preferredProfile: settings.profile };
  }
  private update(change: (settings: AgentSettings) => AgentSettings, current: () => boolean): Promise<void> {
    const result = this.pending.then(async () => {
      if (!current() || this.raw === undefined) throw new Error('La configuración del lanzador no admite escritura.');
      let disk: string | null;
      try { disk = (await boundedJson(this.path, 64 * 1024)).raw; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; disk = null; }
      if (disk !== this.raw) throw new Error('La configuración cambió en disco.');
      const settings = change(this.settings);
      const raw = JSON.stringify(settings, null, 2) + '\n';
      if (raw !== this.raw) await replaceWorkspaceFile(this.path, raw, current);
      this.raw = raw; this.settings = settings;
    });
    this.pending = result.then(() => {}, () => {});
    return result;
  }
  async setPath(id: AgentId, path: string | null, current: () => boolean): Promise<void> {
    if (path !== null && !await resolveAgentInvocation(id, path)) throw new Error('Selecciona un .exe local o un wrapper npm reconocido para este agente.');
    return this.update(settings => {
      const paths = { ...settings.paths };
      if (path === null) delete paths[id]; else paths[id] = path;
      return { ...settings, paths };
    }, current);
  }
  remember(agent: AgentId, profile: ProfileId | 'auto', current: () => boolean): Promise<void> { return this.update(settings => ({ ...settings, agent, profile }), current); }
  async resolve(id: AgentId): Promise<Invocation> {
    await this.pending;
    const launch = await resolveAgentInvocation(id, this.settings.paths[id]);
    if (!launch) throw new TerminalFault('SHELL_UNAVAILABLE', `${AGENTS[id]} no está disponible. Revisa su instalación o selecciona su ejecutable.`);
    return launch;
  }
  async drain(): Promise<void> { await this.pending; }
}
