import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import { basename, delimiter, join } from 'node:path';
import type { ChatLine, ChatModel } from '../../shared/chat-api.js';
import type { Adapter } from '../codex/adapter.cjs';
import { AcpClient, AcpFault, type AcpUpdate } from './acp-client.cjs';

const local = (value: string) => /^[a-z]:[\\/][^:\x00-\x1f\x7f]*$/i.test(value) && value.length <= 4096;
const safeModel = (value: string) => /^[a-z0-9_.-]+\/[a-z0-9_.:/#-]+$/i.test(value) && value.length <= 256;
const policy = JSON.stringify({ permission: { '*': 'deny' } });
const environment = () => ({ ...process.env, OPENCODE_CONFIG_CONTENT: policy });
export const supportsOpenCode = (version: string) => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return !!match && +match[1]! === 1 && (+match[2]! > 18 || +match[2]! === 18 && +match[3]! >= 29);
};
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function command(executable: string, args: string[], cwd: string, env = environment()): Promise<string> {
  return new Promise((resolve, reject) => execFile(executable, args, {
    cwd, env, shell: false, windowsHide: true, timeout: 15000, maxBuffer: 256 * 1024, encoding: 'utf8',
  }, (error, output) => error ? reject(error) : resolve(output)));
}

/** Only native launchers are executed. Each candidate is checked, not merely the first PATH hit. */
export async function detectOpenCode(cwd: string, path = process.env.PATH ?? ''): Promise<{ executable: string; version: string } | null> {
  const folders = new Set(path.split(delimiter).map(value => value.trim().replace(/^"(.*)"$/, '$1')).filter(local));
  if (process.env.USERPROFILE && local(process.env.USERPROFILE)) folders.add(join(process.env.USERPROFILE, 'scoop', 'shims'));
  let fallback: { executable: string; version: string } | null = null;
  for (const folder of [...folders].slice(0, 128)) {
    try {
      const executable = await realpath(join(folder, 'opencode.exe'));
      if (!local(executable) || basename(executable).toLowerCase() !== 'opencode.exe' || !(await stat(executable)).isFile()) continue;
      const version = (await command(executable, ['--version'], cwd)).trim();
      if (!/^\d+\.\d+\.\d+$/.test(version)) continue;
      const found = { executable, version };
      fallback ??= found;
      if (supportsOpenCode(version)) return found;
    } catch { /* Try another native installation. */ }
  }
  return fallback;
}

async function validatePolicy(executable: string, cwd: string): Promise<void> {
  const raw: unknown = JSON.parse(await command(executable, ['debug', 'config'], cwd));
  if (record(record(raw)?.['permission'])?.['*'] !== 'deny')
    throw new AcpFault('UNSUPPORTED', 'OpenCode no aplicó la restricción de herramientas de Órbita.');
}

async function listModels(executable: string, cwd: string): Promise<ChatModel[]> {
  const output = await command(executable, ['models'], cwd);
  const lines = output.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
  if (!lines.length || lines.length > 500 || lines.some(value => !safeModel(value)) ||
      new Set(lines).size !== lines.length) throw new AcpFault('PROTOCOL', 'OpenCode devolvió un catálogo inválido.');
  return lines.map(model => ({ id: model, model, name: model, description: '', isDefault: false }));
}

function chunk(update: AcpUpdate): { role: ChatLine['role']; text: string } | null {
  if (update.kind !== 'agent_message_chunk' && update.kind !== 'user_message_chunk') return null;
  const content = record(update.update['content']);
  const text = content?.['text'];
  if (content?.['type'] !== 'text' || typeof text !== 'string' || text.length > 64000) return null;
  return { role: update.kind === 'user_message_chunk' ? 'user' : 'assistant', text };
}

export const opencode: Adapter = {
  id: 'opencode', name: 'OpenCode', account: 'Cuenta no verificable por ACP', catalog: true,
  async session({ isolation, cwd, signal, file }, visit) {
    let client: AcpClient | undefined;
    try {
      signal.throwIfAborted();
      const found = file ? { executable: file, version: '' } : await detectOpenCode(isolation);
      if (!found) return 'No se encontró una instalación nativa de OpenCode.';
      const executable = await realpath(found.executable);
      if (!local(executable) || basename(executable).toLowerCase() !== 'opencode.exe')
        return 'La instalación de OpenCode no es compatible.';
      await validatePolicy(executable, cwd);
      signal.throwIfAborted();
      const models = await listModels(executable, cwd);
      signal.throwIfAborted();
      client = await AcpClient.open(executable, ['acp'], cwd, async () => null, environment());
      const agent = client;
      const identity = createHash('sha256').update(executable.toLowerCase()).digest('hex');
      await visit({
        identity, executable, version: agent.agent.version || found.version, models,
        async read(id) {
          const lines: ChatLine[] = [];
          await agent.loadSession(id, cwd, update => {
            const item = chunk(update);
            if (!item) return;
            const last = lines.at(-1);
            if (last?.role === item.role) last.text = (last.text + item.text).slice(0, 128000);
            else if (lines.length < 100) lines.push({ ...item });
          });
          return lines;
        },
        async open(model, previous) {
          const id = previous ?? await agent.newSession(cwd);
          if (previous) await agent.loadSession(previous, cwd, () => {});
          await agent.setModel(id, model);
          return id;
        },
        async send(job, id, _model, input, event) {
          let response = '';
          job.interrupt = () => agent.cancel(id);
          const reason = await agent.prompt(id, input, update => {
            const item = chunk(update);
            if (!item || item.role !== 'assistant') return;
            response += item.text;
            if (response.length > 128000) { agent.cancel(id); return; }
            event({ type: 'lines', lines: [{ role: 'assistant', text: response }] });
          }, signal);
          event({ type: 'done', ...(reason === 'end_turn' ? {} : { error: reason === 'cancelled' ? 'Cancelado.' : `OpenCode terminó: ${reason}.` }) });
        },
      });
    } catch (error) {
      if (signal.aborted) return 'Solicitud cancelada.';
      if (error instanceof AcpFault)
        return error.code === 'AUTH_REQUIRED' ? 'OpenCode requiere autenticación para el proveedor seleccionado.'
          : error.remoteName === 'APIError' ? 'El proveedor de OpenCode devolvió un error de API.'
          : error.rpcCode === -32603 ? 'OpenCode devolvió un error interno (ACP -32603).'
          : error.message;
      return 'No se pudo completar la operación con OpenCode.';
    } finally { await client?.close(); }
  },
};
