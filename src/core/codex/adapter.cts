import type { ChatLine, ChatModel } from '../../shared/chat-api.js';
import { detectCodex } from './installation.cjs';
import { runCodexProbe } from './probe.cjs';
import { historyLines, runTurn, startThread, type Run, type Stream } from './conversation.cjs';

interface Session {
  identity: string;
  executable: string;
  version: string;
  models: ChatModel[];
  read(id: string): Promise<ChatLine[]>;
  open(model: string, previous?: string): Promise<string>;
  send(job: Run, id: string, model: string, input: string, event: Stream): Promise<void>;
}
export interface Adapter {
  id: string;
  name: string;
  account: string;
  catalog: boolean;
  session(
    options: { isolation: string; cwd: string; tools: boolean; signal: AbortSignal; file?: string },
    visit: (session: Session) => Promise<void>,
  ): Promise<string | void>;
}
export const codex: Adapter = {
  id: 'codex',
  name: 'Codex',
  account: 'ChatGPT',
  catalog: true,
  async session({ isolation, cwd, signal, file, tools }, visit) {
    let error = '';
    const result = await runCodexProbe(isolation, {
      signal,
      tools,
      detect: (dir) => detectCodex(dir, undefined, file),
      session: async (client, report, identity) => {
        if (!identity || !report.installation || report.authentication.type !== 'chatgpt') {
          error = 'Se requiere una cuenta local de ChatGPT identificable.';
          throw Error();
        }
        await visit({
          identity,
          executable: report.installation.executable,
          version: report.installation.version,
          models: report.models.map((m) => ({ ...m, name: m.displayName })),
          read: async (id) =>
            historyLines(await client.request('thread/read', { threadId: id, includeTurns: true }), id, cwd),
          open: (model, previous) => startThread(client, cwd, model, tools, previous),
          send: (job, id, model, input, event) =>
            runTurn(client, job, id, cwd, model, input, tools, event, signal),
        });
      },
    });
    if (result.status === 'checked') return;
    if (result.status === 'authentication-required') return 'Inicia sesión con Codex y vuelve a conectar.';
    if (result.status === 'unavailable') return 'No se encontró Codex.';
    if (result.failure?.code === 'UNSUPPORTED_VERSION') return 'Selecciona Codex 0.166.x.';
    if (result.failure?.code === 'CANCELLED') return 'Solicitud cancelada.';
    return error || 'No se pudo completar la operación con Codex.';
  },
};
