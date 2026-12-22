import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { detectCodex, type CodexInstallation } from '../src/core/codex/installation.cjs';
import { parseAccount, parseModelPage, runCodexProbe } from '../src/core/codex/probe.cjs';
import { CodexStdioClient } from '../src/core/codex/stdio-client.cjs';

const fixture = resolve(__dirname, '../../../tests/fixtures/codex-app-server.cjs');
const installation: CodexInstallation = { executable: process.execPath, launcher: 'fixture', source: 'native', version: '0.166.0', appServerAvailable: true, protocolSupported: true };
const connect = (mode: string, cwd: string, timeout = 2000) => new CodexStdioClient(process.execPath, [fixture, mode], cwd, timeout);
async function temporary(t: { after(fn: () => Promise<unknown>): void }): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'Órbita Codex fixture '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return cwd;
}
async function probe(mode: string, cwd: string, signal?: AbortSignal) {
  return runCodexProbe(cwd, { detect: async () => installation, connect: () => connect(mode, cwd), turnTimeoutMs: 200, signal });
}

test('handshake, paginación, selección real, permisos, respuesta Unicode y deltas anteriores al ACK del turno', async t => {
  const cwd = await temporary(t);
  const report = await probe('flow', cwd);
  assert.equal(report.status, 'passed');
  assert.equal(report.localPolicyConfirmed, true);
  assert.equal(report.authentication.type, 'chatgpt');
  assert.equal(report.authentication.operational, true);
  assert.equal(report.models.length, 2);
  assert.equal(report.selectedModel, 'fixture-default');
  assert.equal(report.ephemeralConfirmed, true);
  assert.equal(report.readOnlyConfirmed, true);
  assert.equal(report.responseMatched, true);
  assert.equal(report.streaming.deltas, 3);
  assert.equal(report.streaming.beforeCompletion, true);
  assert.equal(report.streaming.matchesFinal, true);
  assert.equal(report.exit?.code, 0);
  assert.equal(report.exit?.forced, false);
  assert.equal(report.exit?.closed, true);
  assert.doesNotMatch(JSON.stringify(report), /SECRET|thread-private|turn-private|message-private/);
});

test('ausencia, incompatibilidad y autenticación faltante no crean una conversación ni inician login', async t => {
  const cwd = await temporary(t);
  let connected = false;
  const absent = await runCodexProbe(cwd, { detect: async () => null, connect: () => { connected = true; throw new Error(); } });
  assert.equal(absent.status, 'unavailable');
  assert.equal(connected, false);
  const checked = await runCodexProbe(cwd, { detect: async () => installation, connect: () => connect('flow', cwd), checkOnly: true });
  assert.equal(checked.status, 'checked');
  assert.equal(checked.models.length, 2);
  assert.equal(checked.threadCreated, false);
  assert.equal(checked.exit?.code, 0);
  const incompatible = await runCodexProbe(cwd, { detect: async () => ({ ...installation, protocolSupported: false }), connect: () => { connected = true; throw new Error(); } });
  assert.equal(incompatible.failure?.code, 'UNSUPPORTED_VERSION');
  assert.equal(connected, false);
  const missing = await probe('missing-auth', cwd);
  assert.equal(missing.status, 'authentication-required');
  assert.equal(missing.threadCreated, false);
  assert.equal(missing.transport?.responses, 3);
  assert.equal(missing.exit?.code, 0);
  const provider = await probe('not-required', cwd);
  assert.equal(provider.status, 'passed');
  assert.equal(provider.authentication.status, 'not-required');
  assert.equal(provider.authentication.operational, false);
});

test('valida datos externos y proyecta solo presencia/tipo de cuenta', () => {
  for (const value of [null, [], {}, { requiresOpenaiAuth: 'true' }, { requiresOpenaiAuth: true, account: { type: 'unknown' } }]) assert.throws(() => parseAccount(value));
  assert.deepEqual(parseAccount({ requiresOpenaiAuth: true, account: { type: 'apiKey', apiKey: 'SECRET' } }), { status: 'present', type: 'apiKey', operational: false });
  for (const value of [null, {}, { data: [], nextCursor: 4 }, { data: [{ model: 'x' }], nextCursor: null }]) assert.throws(() => parseModelPage(value));
});

test('detiene la prueba antes de crear threads si la configuración conserva MCP habilitados', async t => {
  const cwd = await temporary(t);
  const report = await probe('mcp-enabled', cwd);
  assert.equal(report.status, 'failed');
  assert.equal(report.failure?.code, 'UNSAFE_LOCAL_CONFIGURATION');
  assert.equal(report.stage, 'configuration');
  assert.equal(report.localPolicyConfirmed, false);
  assert.equal(report.threadCreated, false);
  assert.equal(report.authentication.status, 'unchecked');
  assert.equal(report.exit?.code, 0);
  assert.equal(report.mcpIsolation.disabledServers, 1);
  assert.equal(report.mcpIsolation.preflightExit?.code, 0);
  assert.equal(report.mcpIsolation.restarted, false);
  assert.doesNotMatch(JSON.stringify(report), /SECRET|synthetic|model_providers/);
});

test('aísla MCP solo con overrides temporales, reinicializa y verifica antes de consultar la cuenta', async t => {
  const cwd = await temporary(t);
  const calls: string[][] = [];
  const report = await runCodexProbe(cwd, {
    detect: async () => installation,
    connect: (_installation, overrides) => {
      calls.push([...overrides]);
      return connect(calls.length === 1 ? 'mcp-enabled' : 'flow', cwd);
    },
    checkOnly: true,
  });
  assert.deepEqual(calls, [[], ['mcp_servers.synthetic.enabled=false']]);
  assert.equal(report.status, 'checked');
  assert.equal(report.localPolicyConfirmed, true);
  assert.equal(report.mcpIsolation.disabledServers, 1);
  assert.equal(report.mcpIsolation.restarted, true);
  assert.equal(report.mcpIsolation.preflightExit?.code, 0);
  assert.equal(report.mcpIsolation.preflightExit?.forced, false);
  assert.equal(report.exit?.code, 0);
  assert.equal(report.exit?.forced, false);
  assert.equal(report.threadCreated, false);
  assert.equal(report.models.length, 2);
  assert.doesNotMatch(JSON.stringify(report), /SECRET|synthetic|model_providers/);
});

test('rechaza política débil, fallo RPC, turno fallido, ID ajeno, herramienta y petición de aprobación', async t => {
  const cwd = await temporary(t);
  for (const [mode, code] of [['policy', 'POLICY_MISMATCH'], ['rpc-error', 'RPC_ERROR'], ['turn-failed', 'TURN_FAILED'], ['mismatched-turn', 'TURN_FAILED'], ['unexpected-tool', 'UNEXPECTED_TOOL'], ['approval', 'SERVER_REQUEST_DENIED']] as const) {
    const report = await probe(mode, cwd);
    assert.equal(report.status, 'failed', mode);
    assert.equal(report.failure?.code, code, mode);
    assert.equal(report.exit?.closed, true, mode);
    assert.doesNotMatch(JSON.stringify(report), /SECRET|private/);
    if (mode === 'policy') assert.equal(report.turnCompleted, false);
    if (mode === 'rpc-error') assert.equal(report.failure?.rpcCode, -32602);
    if (mode === 'approval') assert.equal(report.transport?.serverRequestsDenied, 1);
  }
});

test('correlaciona respuestas fuera de orden sin mezclar IDs', async t => {
  const cwd = await temporary(t);
  const client = connect('flow', cwd);
  t.after(() => client.close());
  await client.request('initialize', {}); client.notify('initialized', {});
  assert.deepEqual(await Promise.all([client.request('echoA', {}), client.request('echoB', {})]), ['A', 'B']);
  assert.equal((await client.close()).code, 0);
});

test('rechaza JSONL malformado, mensaje excesivo, EOF parcial, salida temprana y timeout; drena procesos', async t => {
  const cwd = await temporary(t);
  for (const [mode, code] of [['malformed', 'PROTOCOL_ERROR'], ['oversize', 'OUTPUT_LIMIT'], ['incomplete', 'PROTOCOL_ERROR'], ['exit', 'PROCESS_EXIT'], ['timeout', 'TIMEOUT']] as const) {
    const client = connect(mode, cwd, mode === 'timeout' ? 150 : 2000);
    await assert.rejects(client.request('initialize', {}), { code });
    assert.equal((await client.close()).closed, true, mode);
  }
  const missing = new CodexStdioClient(join(cwd, 'missing.exe'), [], cwd);
  await assert.rejects(missing.request('initialize', {}), { code: 'PROCESS_ERROR' });
  assert.equal((await missing.close()).closed, true);
});

test('cancela, interrumpe turnos por plazo y distingue terminación forzada del cierre limpio', async t => {
  const cwd = await temporary(t);
  const timeout = await probe('turn-timeout', cwd);
  assert.equal(timeout.failure?.code, 'TURN_TIMEOUT');
  assert.equal(timeout.exit?.code, 0);
  const controller = new AbortController(); controller.abort();
  const cancelled = await probe('flow', cwd, controller.signal);
  assert.equal(cancelled.failure?.code, 'CANCELLED');
  assert.equal(cancelled.initialized, false);
  const client = connect('hold-exit', cwd);
  await client.request('initialize', {});
  const exit = await client.close(100);
  assert.equal(exit.forced, true);
  assert.equal(exit.closed, true);
});

test('distingue cuota agotada de autenticación ausente sin exponer el diagnóstico del proveedor', async t => {
  const cwd = await temporary(t);
  const report = await probe('quota', cwd);
  assert.equal(report.status, 'failed');
  assert.equal(report.authentication.status, 'present');
  assert.equal(report.authentication.operational, false);
  assert.equal(report.failure?.code, 'TURN_ERROR');
  assert.deepEqual(report.upstreamError, { code: 'usageLimitExceeded', httpStatusCode: null, willRetry: false });
  assert.equal(report.streaming.deltas, 0);
  assert.equal(report.exit?.code, 0);
  assert.doesNotMatch(JSON.stringify(report), /SECRET|private/);
});

test('distingue un paquete npm incompleto sin ejecutar el wrapper ni su entrada JavaScript', { skip: process.platform !== 'win32' }, async t => {
  const cwd = await temporary(t);
  const pkg = join(cwd, 'node_modules', '@openai', 'codex');
  const entry = join(pkg, 'bin', 'codex.js');
  await mkdir(dirname(entry), { recursive: true });
  await writeFile(entry, 'throw new Error("El launcher no debe ejecutarse");');
  await writeFile(join(cwd, 'codex.cmd'), 'Nunca ejecutar este wrapper');
  await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: '@openai/codex', bin: { codex: 'bin/codex.js' } }));
  // The recognized npm installation is incomplete: report inaccessible rather than launching a shell.
  await assert.rejects(detectCodex(cwd, [cwd, dirname(process.execPath)].join(';')), { code: 'INACCESSIBLE' });
});
