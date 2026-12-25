import { randomUUID } from 'node:crypto';
import { realpathSync, existsSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
import type { ChatLine, ChatEvent } from '../../shared/chat-api.js';
import { record, text, type CodexStdioClient } from './stdio-client.cjs';
import { CodexFault } from './installation.cjs';

export type Stream = (event: Omit<ChatEvent, 'space' | 'id'>) => void;
export interface Run {
  interrupt?: () => void;
  decide?: (request: string, allow: boolean) => void;
}

export function historyLines(value: unknown, id: string, cwd: string): ChatLine[] {
  const thread = record(record(value)?.['thread']);
  if (thread?.['id'] !== id || thread['cwd'] !== cwd || !Array.isArray(thread['turns'])) throw Error();
  const lines: ChatLine[] = [];
  for (const turn of thread['turns'].slice(-50)) {
    const items = record(turn)?.['items'];
    if (!Array.isArray(items)) throw Error();
    for (const raw of items) {
      const item = record(raw);
      if (item?.['type'] === 'agentMessage' && text(item['text'], 128000))
        lines.push({ role: 'assistant', text: item['text'] });
      if (item?.['type'] === 'userMessage' && Array.isArray(item['content'])) {
        for (const part of item['content']) {
          const input = record(part);
          if (input?.['type'] === 'text' && text(input['text'], 8000))
            lines.push({ role: 'user', text: input['text'] });
        }
      }
    }
  }
  return lines.slice(-100);
}

export async function startThread(
  client: CodexStdioClient,
  cwd: string,
  model: string,
  tools: boolean,
  id?: string,
) {
  const policy = { cwd, model, approvalPolicy: tools ? 'untrusted' : 'never', sandbox: 'read-only' };
  const reply = record(
    await (id
      ? client.request('thread/resume', { ...policy, threadId: id })
      : client.request('thread/start', {
          ...policy,
          ephemeral: false,
          ...(tools ? {} : { environments: [] }),
          developerInstructions: tools
            ? 'Request approval for project operations.'
            : 'Text only. Never use tools or read files.',
        })),
  );
  const thread = record(reply?.['thread']);
  const sandbox = record(reply?.['sandbox']);
  if (
    !thread ||
    !text(thread['id'], 256) ||
    (id && id !== thread['id']) ||
    thread['cwd'] !== cwd ||
    thread['ephemeral'] !== false ||
    sandbox?.['type'] !== 'readOnly' ||
    sandbox['networkAccess'] !== false ||
    reply?.['approvalPolicy'] !== policy.approvalPolicy
  )
    throw Error();
  return thread['id'];
}

export async function runTurn(
  client: CodexStdioClient,
  run: Run,
  id: string,
  cwd: string,
  model: string,
  input: string,
  tools: boolean,
  emit: Stream,
  signal: AbortSignal,
): Promise<void> {
  let turn: string | undefined;
  let lastError = '';
  let stopped = false;
  const items = new Map<string, ChatLine>();
  const completed = new Set<string>();
  const permissions = new Map<string, (allow: boolean) => void>();
  const clear = () => {
    for (const answer of permissions.values()) answer(false);
    permissions.clear();
  };
  let finish!: (error: string) => void;
  const ending = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const edits = new Map<string, string>();
  let batch: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(batch);
    batch = undefined;
    if (items.size) emit({ type: 'lines', lines: Array.from(items.values()) });
  };
  const publish = () => {
    if (items.size > 100 || Array.from(items.values()).reduce((n, item) => n + item.text.length, 0) > 160000) {
      items.clear();
      return finish('Respuesta demasiado extensa.');
    }
    batch ??= setTimeout(flush, 40);
  };
  const timeout = setTimeout(() => finish('Tiempo de espera agotado.'), 300000);
  const off = client.onFailure(() => finish('Codex se desconectó.'));
  const cancel = () => finish('Cancelado.');
  signal.addEventListener('abort', cancel, { once: true });
  const staged: { name: string; params: unknown }[] = [];
  let stagedBytes = 0;
  let confirmedTurn = false;
  const handleNotification = (name: string, params: unknown) => {
    const p = record(params);
    if (p?.['threadId'] !== id) return;
    if (name === 'serverRequest/resolved') {
      if (p['turnId'] && p['turnId'] !== turn) return;
      clear();
      return;
    }
    const info = record(p['turn']);
    const target = info?.['id'] ?? p['turnId'];
    if (!text(target, 256) || (turn && target !== turn)) return;
    turn = target;
    if (name === 'turn/completed') {
      finish(
        info?.['status'] === 'completed'
          ? ''
          : info?.['status'] === 'interrupted'
            ? 'Cancelado.'
            : lastError || 'El turno falló. Comprueba la conexión y la cuota.',
      );
    } else if (name === 'error') {
      const code = record(p['error'])?.['codexErrorInfo'];
      lastError =
        code === 'usageLimitExceeded' ? 'Se agotó la cuota de Codex.' : 'Codex no pudo completar el turno.';
    } else if (name === 'item/agentMessage/delta') {
      const key = p['itemId'],
        delta = p['delta'];
      if (!text(key, 256) || completed.has(key) || !text(delta, 64000)) return;
      const value = (items.get(key)?.text ?? '') + delta;
      if (value.length > 128000 || items.size > 100) return finish('Respuesta demasiado extensa.');
      items.set(key, { role: 'assistant', text: value });
      publish();
    } else if (name === 'item/started' && tools) {
      const item = record(p['item']);
      if (
        item?.['type'] === 'fileChange' &&
        text(item['id'], 256) &&
        Array.isArray(item['changes']) &&
        item['changes'].length === 1
      ) {
        const change = record(item['changes'][0]);
        if (
          !change ||
          !text(change['path'], 512) ||
          !text(change['diff'], 2000) ||
          record(change['kind'])?.['move_path']
        )
          return;
        try {
          const path = resolve(cwd, change['path']);
          const rel = relative(cwd, realpathSync(existsSync(path) ? path : dirname(path)));
          if (
            !isAbsolute(rel) &&
            !rel.startsWith('..') &&
            relative(cwd, path) &&
            !relative(cwd, path).startsWith('..') &&
            !isAbsolute(relative(cwd, path))
          ) {
            edits.set(item['id'], path + '\n' + change['diff']);
          }
        } catch {
          /* A path whose parent cannot be resolved is not approvable. */
        }
      }
    } else if (name === 'item/completed') {
      const item = record(p['item']);
      const key = item?.['id'];
      if (!item || !text(key, 256)) return;
      completed.add(key);
      edits.delete(key);
      if (item['type'] === 'agentMessage' && text(item['text'], 128000))
        items.set(key, { role: 'assistant', text: item['text'] });
      if (item['type'] === 'commandExecution' || item['type'] === 'fileChange')
        items.set(key, {
          role: 'tool',
          text:
            (item['type'] === 'commandExecution' ? 'Comando' : 'Archivo') +
            ' · ' +
            (item['status'] === 'completed' ? 'completado' : 'sin completar'),
        });
      publish();
    }
  };
  const stop = client.onNotification((name, params) => {
    if (confirmedTurn) { handleNotification(name, params); return; }
    if (record(params)?.['threadId'] !== id) return;
    const bytes = Buffer.byteLength(JSON.stringify(params) ?? '');
    stagedBytes += bytes;
    if (staged.length >= 512 || stagedBytes > 2 * 1024 * 1024)
      throw new CodexFault('OUTPUT_LIMIT', 'Demasiados eventos antes de confirmar el turno de Codex.');
    staged.push({ name, params });
  });
  run.decide = (key, allow) => permissions.get(key)?.(allow);
  client.approval = (method, raw, answer) => {
    const p = record(raw);
    if (
      !tools ||
      !turn ||
      p?.['threadId'] !== id ||
      p['turnId'] !== turn ||
      permissions.size ||
      stopped ||
      !text(p['itemId'], 256) ||
      completed.has(p['itemId']) ||
      p['grantRoot'] ||
      p['networkApprovalContext'] ||
      p['additionalPermissions'] ||
      (p['availableDecisions'] != null &&
        (!Array.isArray(p['availableDecisions']) || !p['availableDecisions'].includes('accept')))
    )
      return false;
    const command = method === 'item/commandExecution/requestApproval';
    if (command && (!text(p['cwd']) || resolve(p['cwd']) !== resolve(cwd))) return false;
    const detail = command
      ? p['command']
      : method === 'item/fileChange/requestApproval'
        ? edits.get(p['itemId'])
        : null;
    if (!text(detail, 2600) || /[\x00-\x08\x0b-\x1f\u202a-\u202e\u2066-\u2069]/.test(detail)) return false;
    const key = randomUUID();
    const timer = setTimeout(() => permissions.get(key)?.(false), 60000);
    permissions.set(key, (allow) => {
      clearTimeout(timer);
      permissions.delete(key);
      answer(allow);
      emit({ type: 'resolved' });
    });
    emit({
      type: 'approval',
      request: key,
      detail: (command ? 'Comando' : 'Cambio de archivo') + ' · ' + cwd + '\n' + detail,
    });
    return true;
  };
  run.interrupt = () => {
    stopped = true;
    clear();
    if (turn)
      void client
        .request('turn/interrupt', { threadId: id, turnId: turn })
        .catch(() => finish('No se pudo confirmar la cancelación.'));
  };
  try {
    signal.throwIfAborted();
    const reply = record(
      await client.request('turn/start', {
        threadId: id,
        model,
        cwd,
        input: [{ type: 'text', text: input }],
        approvalPolicy: tools ? 'untrusted' : 'never',
        sandboxPolicy: { type: 'readOnly', networkAccess: false },
        ...(tools ? {} : { environments: [] }),
      }),
    );
    const key = record(reply?.['turn'])?.['id'];
    if (!text(key, 256)) throw new CodexFault('PROTOCOL_ERROR', 'Codex no confirmó el identificador del turno.');
    turn = key;
    confirmedTurn = true;
    for (const pending of staged) handleNotification(pending.name, pending.params);
    staged.length = 0;
    if (stopped) run.interrupt();
    const error = await ending;
    flush();
    if (error) emit({ type: 'done', error });
    else emit({ type: 'done' });
  } finally {
    clearTimeout(batch);
    off();
    stop();
    clear();
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
