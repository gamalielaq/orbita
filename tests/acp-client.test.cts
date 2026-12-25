import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { AcpClient, AcpFault } from '../src/core/agents/acp-client.cjs';

const fixture = resolve(__dirname, '../../../tests/fixtures/acp-agent.cjs');
const workspace = () => mkdtemp(join(tmpdir(), 'orbita-acp-'));
const connect = (cwd: string, mode = 'normal', decide?: Parameters<typeof AcpClient.open>[3]) =>
  AcpClient.open(process.execPath, [fixture, mode], cwd, decide);

test('ACP negotiates capabilities, lists dynamic models, selects one, streams and closes', async t => {
  const cwd = await workspace();
  const client = await connect(cwd);
  t.after(async () => { await client.close(); await rm(cwd, { recursive: true, force: true }); });
  assert.equal(client.agent.name, 'fixture');
  assert.equal(client.capabilities.sessionOptions, true);
  assert.equal(await client.authentication(), 'authenticated');
  const catalog = await client.models(cwd);
  assert.deepEqual(catalog?.models.map(model => model.id), ['model-a', 'model-b']);
  await assert.rejects(client.newSession(cwd, 'invented'), { code: 'INVALID' });
  const id = await client.newSession(cwd, 'model-b');
  await client.setModel(id, 'model-a');
  const chunks: string[] = [];
  assert.equal(await client.prompt(id, 'Respond', event => {
    if (event.kind === 'agent_message_chunk') chunks.push((event.update['content'] as { text: string }).text);
  }), 'end_turn');
  assert.equal(chunks.join(''), 'Hola Órbita');
  await client.closeSession(id);
  await client.close();
});

test('ACP cancellation terminates an active turn', async t => {
  const cwd = await workspace();
  const client = await connect(cwd, 'cancel');
  t.after(async () => { await client.close(); await rm(cwd, { recursive: true, force: true }); });
  const id = await client.newSession(cwd);
  const controller = new AbortController();
  const pending = client.prompt(id, 'Wait', () => {}, controller.signal);
  controller.abort();
  assert.equal(await pending, 'cancelled');
});

test('ACP only accepts an explicit matching permission choice', async t => {
  const cwd = await workspace();
  const client = await connect(cwd, 'permission', async request => {
    assert.equal(request.toolCallId, 'tool-1');
    return 'allow';
  });
  t.after(async () => { await client.close(); await rm(cwd, { recursive: true, force: true }); });
  const id = await client.newSession(cwd);
  const chunks: string[] = [];
  assert.equal(await client.prompt(id, 'Request permission', event => {
    if (event.kind === 'agent_message_chunk') chunks.push((event.update['content'] as { text: string }).text);
  }), 'end_turn');
  assert.deepEqual(chunks, ['approved']);
});

test('ACP rejects incompatible protocol versions and closes the child', async t => {
  const cwd = await workspace();
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await assert.rejects(connect(cwd, 'incompatible'), (error: unknown) =>
    error instanceof AcpFault && error.code === 'UNSUPPORTED');
});
