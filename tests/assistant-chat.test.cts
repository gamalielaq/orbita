import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preferCompatible } from '../src/core/codex/installation.cjs';
import { parseChatAction } from '../src/shared/chat-api.js';
import { ChatIndex } from '../src/core/codex/chat-index.cjs';

test('compatible candidate and safe fallback', () => {
  const bad = { protocolSupported: false, appServerAvailable: true };
  const good = { protocolSupported: true, appServerAvailable: true };
  assert.equal(preferCompatible([bad, good]), good);
  assert.equal(preferCompatible([bad]), bad);
});
test('reject paths, empty messages, implicit grants and unscoped commands', () => {
  assert.ok(parseChatAction({ kind: 'send', space: 's', text: 'Hola', model: 'm' }));
  assert.ok(parseChatAction({ kind: 'select', space: 's', agent: 'opencode', model: 'openai/gpt-5.4-mini' }));
  for (const action of [
    { kind: 'send', space: 's', text: ' ', model: 'm' },
    { kind: 'send', space: 's', text: 'Hola', model: 'm', cwd: 'x' },
    { kind: 'cancel' },
    { kind: 'approve', space: 's', id: 'a' },
  ])
    assert.equal(parseChatAction(action), null);
});
test('conversation ownership and isolated model preference', () => {
  const index = new ChatIndex(':memory:');
  index.put('s', 'c', 'user', 'cwd', 't');
  index.select('s', 'c', 'm');
  assert.equal(index.list('b', 'c', 'user').length, 0);
  assert.equal(index.list('s', 'c', 'other').length, 0);
  assert.equal(index.list('s', 'c', 'user')[0]?.id, 't');
  assert.equal(index.model('s', 'c'), 'm');
  index.remove('s');
  assert.equal(index.list('s', 'c', 'user').length, 0);
  index.close();
});

import { Chat } from '../src/core/codex/chat.cjs';
import { ChatHub } from '../src/core/agents/chat-hub.cjs';
import type { Adapter } from '../src/core/codex/adapter.cjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('provider without model catalogue, no cross-space reads, no auto execution', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'orbita-test-'));
  const supervisor = new Chat(
    dir,
    () => null,
    () => {},
    async () => dir,
    {
      id: 'fake',
      name: 'Fake',
      account: 'Local',
      catalog: false,
      async session(options, visit) {
        await visit({
          identity: 'mock',
          executable: 'fake',
          version: '1',
          models: [],
          async read() {
            return [];
          },
          async open() {
            return 't1';
          },
          async send() {
            throw Error();
          },
        });
      },
    },
  );
  try {
    const s = await supervisor.action({ space: 'a', kind: 'connect' });
    assert.equal(s.connected, true);
    assert.equal(s.models[0]?.id, 'default');
    assert.ok((await supervisor.action({ space: 'b', kind: 'read', id: 't1' })).error);
    assert.ok(
      (await supervisor.action({ space: 'a', kind: 'send', tools: true, text: 'mock', model: 'default' })).error,
    );
  } finally {
    await supervisor.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('agent routing keeps model preferences and conversation indices separate', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'orbita-agents-'));
  const adapter = (id: string): Adapter => ({
    id, name: id, account: id, catalog: true,
    async session(_options, visit) {
      await visit({
        identity: id, executable: id, version: '1',
        models: [{ id: `${id}-model`, model: `${id}-model`, name: id, description: '', isDefault: true }],
        async read() { return []; },
        async open() { return `${id}-thread`; },
        async send(_job, _thread, _model, _text, emit) { emit({ type: 'done' }); },
      });
    },
  });
  const events: string[] = [];
  const hub = new ChatHub(dir, () => null, event => events.push(event.agent ?? ''), async () => dir,
    [adapter('codex'), adapter('opencode')]);
  try {
    for (const id of ['codex', 'opencode'] as const) {
      const state = await hub.action({ kind: 'connect', space: 's', agent: id });
      assert.equal(state.agent, id);
      assert.equal(state.models[0]?.id, `${id}-model`);
      await hub.action({ kind: 'select', space: 's', agent: id, model: `${id}-model` });
      await hub.action({ kind: 'send', space: 's', agent: id, model: `${id}-model`, text: 'test' });
    }
    await new Promise(resolve => setTimeout(resolve, 20));
    const first = await hub.action({ kind: 'state', space: 's', agent: 'codex' });
    const second = await hub.action({ kind: 'state', space: 's', agent: 'opencode' });
    assert.equal(first.selected, 'codex-model');
    assert.equal(second.selected, 'opencode-model');
    assert.deepEqual(first.history.map(item => item.id), ['codex-thread']);
    assert.deepEqual(second.history.map(item => item.id), ['opencode-thread']);
    assert.ok(events.includes('codex') && events.includes('opencode'));
  } finally {
    await hub.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

import { runTurn, type Run } from '../src/core/codex/conversation.cjs';
import type { CodexStdioClient } from '../src/core/codex/stdio-client.cjs';
import type { ChatEvent } from '../src/shared/chat-api.js';

test('permissions are scoped to request, thread and turn; cancellation waits for interrupted', async () => {
  let notify!: (method: string, params: unknown) => void;
  const calls: string[] = [];
  const fake = {
    onFailure: () => () => {},
    onNotification(fn: typeof notify) {
      notify = fn;
      return () => {};
    },
    async request(name: string) {
      calls.push(name);
      return { turn: { id: 'turn' } };
    },
  } as unknown as CodexStdioClient;
  const run: Run = {};
  const events: Omit<ChatEvent, 'space' | 'id'>[] = [];
  const finished = runTurn(
    fake,
    run,
    'thread',
    process.cwd(),
    'm',
    'hello',
    true,
    (e) => events.push(e),
    new AbortController().signal,
  );
  await Promise.resolve();
  const ids = { threadId: 'thread', turnId: 'turn', itemId: 'cmd' };
  notify('item/agentMessage/delta', { ...ids, delta: 'a' });
  notify('item/agentMessage/delta', { ...ids, delta: 'a' });
  const answers: boolean[] = [];
  const params = { ...ids, cwd: process.cwd(), command: 'echo ok' };
  const ask = (p: unknown) =>
    fake.approval!('item/commandExecution/requestApproval', p, (answer) => answers.push(answer));
  assert.equal(ask({ ...params, turnId: 'other' }), false);
  assert.equal(ask({ ...params, additionalPermissions: {} }), false);
  assert.equal(ask(params), true);
  const key = events.at(-1)?.request!;
  run.decide!('foreign', true);
  run.decide!(key, false);
  run.decide!(key, true);
  assert.deepEqual(answers, [false]);
  notify('item/started', {
    ...ids,
    item: { type: 'fileChange', id: 'file', changes: [{ path: 'sample.txt', diff: '+abc' }] },
  });
  assert.equal(
    fake.approval!('item/fileChange/requestApproval', { ...ids, itemId: 'file' }, (answer) =>
      answers.push(answer),
    ),
    true,
  );
  run.decide!(events.at(-1)?.request!, true);
  assert.deepEqual(answers, [false, true]);
  run.interrupt!();
  assert.equal(calls.at(-1), 'turn/interrupt');
  assert.ok(!events.some((e) => e.type === 'done'));
  notify('turn/completed', { threadId: 'thread', turn: { id: 'turn', status: 'interrupted' } });
  await finished;
  assert.equal(events.filter((e) => e.type === 'lines').at(-1)?.lines?.[0]?.text, 'aa');
  assert.equal(events.at(-1)?.error, 'Cancelado.');
});

test('resumed thread ignores old turn events before the new turn acknowledgement', async () => {
  let notify!: (method: string, params: unknown) => void;
  let acknowledge!: (value: unknown) => void;
  const fake = {
    onFailure: () => () => {},
    onNotification(fn: typeof notify) { notify = fn; return () => {}; },
    request() { return new Promise<unknown>(resolve => { acknowledge = resolve; }); },
  } as unknown as CodexStdioClient;
  const events: Omit<ChatEvent, 'space' | 'id'>[] = [];
  const running = runTurn(fake, {}, 'thread', process.cwd(), 'model', 'next', false,
    event => events.push(event), new AbortController().signal);
  notify('turn/started', { threadId: 'thread', turn: { id: 'old' } });
  notify('item/agentMessage/delta', { threadId: 'thread', turnId: 'old', itemId: 'old-item', delta: 'stale' });
  notify('turn/completed', { threadId: 'thread', turn: { id: 'old', status: 'completed' } });
  notify('item/agentMessage/delta', { threadId: 'thread', turnId: 'new', itemId: 'new-item', delta: 'fresh' });
  notify('turn/completed', { threadId: 'thread', turn: { id: 'new', status: 'completed' } });
  acknowledge({ turn: { id: 'new' } });
  await running;
  assert.deepEqual(events.filter(event => event.type === 'lines').at(-1)?.lines, [{ role: 'assistant', text: 'fresh' }]);
  assert.equal(events.at(-1)?.type, 'done');
  assert.equal(events.at(-1)?.error, undefined);
});
