// Local protocol fixture: no Codex, network, credentials, shell or PTY.
const readline = require('node:readline');
const mode = process.argv[2] || 'flow';
const reply = 'Conexión con Órbita establecida';
let initialized = false, acknowledged = false, firstEcho;
const send = value => process.stdout.write(JSON.stringify(value) + '\n');
const notify = (method, params) => send({ method, params });
const result = (id, value) => send({ id, result: value });
const fail = id => send({ id, error: { code: -32602, message: 'SECRET: upstream diagnostic must never be logged', data: { token: 'SECRET' } } });
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const request = JSON.parse(line);
  const { id, method, params } = request;
  if (!method) return;
  if (mode === 'timeout') return;
  if (mode === 'malformed') { process.stdout.write('{broken}\n'); return; }
  if (mode === 'oversize') { process.stdout.write('x'.repeat(2 * 1024 * 1024 + 1)); return; }
  if (mode === 'exit') { process.exit(7); }
  if (mode === 'incomplete') { process.stdout.write('{'); process.exit(0); }
  if (method === 'initialize') {
    if (initialized) return fail(id);
    initialized = true;
    return result(id, { userAgent: 'fixture/0.166.0', codexHome: 'SECRET_HOME' });
  }
  if (method === 'initialized') { acknowledged = true; return; }
  if (!initialized || !acknowledged) return fail(id);
  if (method === 'config/read') return result(id, { config: {
    features: { ...Object.fromEntries(['shell_tool', 'unified_exec', 'shell_snapshot', 'shell_snapshot_v2', 'hooks', 'apps', 'plugins', 'js_repl', 'multi_agent', 'memories', 'memory_tool'].map(key => [key, false])), multi_agent_v2: { enabled: false } },
    notify: [], mcp_servers: mode === 'mcp-enabled' ? { synthetic: { enabled: true, http_headers: { Authorization: 'SECRET' } } } : {},
    model_providers: { neverAccess: { api_key: 'SECRET_PROVIDER' } },
  } });
  if (method === 'echoA') { firstEcho = id; return; }
  if (method === 'echoB') { result(id, 'B'); result(firstEcho, 'A'); return; }
  if (method === 'account/read') {
    if (params.refreshToken !== false) return fail(id);
    return result(id, { requiresOpenaiAuth: mode !== 'not-required', account: ['missing-auth', 'not-required'].includes(mode) ? null : { type: 'chatgpt', email: 'SECRET_EMAIL', planType: 'SECRET_PLAN' } });
  }
  if (method === 'model/list') {
    if (mode === 'rpc-error') return fail(id);
    if (mode === 'empty-catalog') return result(id, { data: [], nextCursor: null });
    const model = (name, isDefault) => ({ id: name, model: name, displayName: name, description: 'Descripción del catálogo de prueba', isDefault });
    return result(id, { data: [model(params.cursor ? 'fixture-default' : 'fixture-other', !!params.cursor)], nextCursor: params.cursor ? null : 'next' });
  }
  if (method === 'thread/start') {
    if (params.ephemeral !== true || params.approvalPolicy !== 'never' || params.sandbox !== 'read-only' || params.environments.length !== 0 || params.model !== 'fixture-default') return fail(id);
    return result(id, { thread: { id: 'thread-private', ephemeral: mode !== 'policy', path: null }, approvalPolicy: 'never', sandbox: { type: 'readOnly', networkAccess: false } });
  }
  if (method === 'turn/interrupt') return result(id, {});
  if (method === 'turn/start') {
    if (params.threadId !== 'thread-private' || params.approvalPolicy !== 'never' || params.sandboxPolicy.type !== 'readOnly' || params.sandboxPolicy.networkAccess !== false || params.input[0].text !== `Responde únicamente con: ${reply}`) return fail(id);
    const threadId = 'thread-private', turnId = 'turn-private', itemId = 'message-private';
    const scope = { threadId, turnId };
    if (mode === 'approval') { send({ id: 'approval-private', method: 'item/commandExecution/requestApproval', params: { ...scope, command: 'SECRET_COMMAND' } }); return; }
    notify('turn/started', { threadId, turn: { id: turnId, status: 'inProgress' } });
    if (mode === 'quota') {
      notify('error', { ...scope, willRetry: false, error: { message: 'SECRET_EMAIL SECRET_QUOTA_DETAILS', codexErrorInfo: 'usageLimitExceeded' } });
      notify('turn/completed', { threadId, turn: { id: turnId, status: 'failed', error: { message: 'SECRET' } } });
      result(id, { turn: { id: turnId } });
      return;
    }
    if (mode === 'unexpected-tool') { notify('item/started', { ...scope, item: { type: 'commandExecution', command: 'SECRET_COMMAND' } }); return; }
    if (mode === 'turn-timeout') { result(id, { turn: { id: turnId } }); return; }
    notify('item/started', { ...scope, item: { type: 'agentMessage', id: itemId } });
    for (const delta of ['Conexión ', 'con Órbita ', 'establecida']) notify('item/agentMessage/delta', { ...scope, itemId, delta });
    notify('item/completed', { ...scope, item: { type: 'agentMessage', id: itemId, text: reply } });
    notify('turn/completed', { threadId, turn: { id: mode === 'mismatched-turn' ? 'other-turn' : turnId, status: mode === 'turn-failed' ? 'failed' : 'completed', error: mode === 'turn-failed' ? { message: 'SECRET_ERROR' } : null } });
    // Deliberately put notifications before the turn/start response to exercise races.
    result(id, { turn: { id: turnId, status: 'inProgress' } });
    return;
  }
  fail(id);
});
rl.on('close', () => {
  if (mode === 'hold-exit') { setInterval(() => {}, 1000); return; }
  process.exitCode = 0;
});
