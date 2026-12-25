const readline = require('node:readline');

const mode = process.argv[2] || 'normal';
let nextId = 100;
let activePrompt;
const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const result = (id, value) => send({ id, result: value });
const update = text => send({ method: 'session/update', params: {
  sessionId: 'fixture-session', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
} });

readline.createInterface({ input: process.stdin }).on('line', line => {
  const message = JSON.parse(line);
  switch (message.method) {
    case 'initialize':
      result(message.id, { protocolVersion: mode === 'incompatible' ? 99 : 1,
        agentInfo: { name: 'fixture', version: '1.0' },
        agentCapabilities: { loadSession: true, sessionCapabilities: { options: {}, close: {} }, auth: { status: {} } },
      });
      break;
    case 'auth/status': result(message.id, { state: 'authenticated' }); break;
    case 'session/options': result(message.id, { configOptions: [{
      id: 'model', category: 'model', type: 'select', currentValue: 'model-a',
      options: [{ value: 'model-a', name: 'Model A' }, { value: 'model-b', name: 'Model B' }],
    }] }); break;
    case 'session/new':
      result(message.id, { sessionId: 'fixture-session', configOptions: [{
        id: 'model', currentValue: message.params.configOptions?.[0]?.value || 'model-a',
      }] });
      break;
    case 'session/load': result(message.id, {}); break;
    case 'session/set_config_option': result(message.id, { configOptions: [{
      id: 'model', currentValue: message.params.value,
    }] }); break;
    case 'session/prompt':
      activePrompt = message.id;
      if (mode === 'cancel') break;
      if (mode === 'permission') {
        send({ id: ++nextId, method: 'session/request_permission', params: {
          sessionId: 'fixture-session', toolCall: { toolCallId: 'tool-1', title: 'Read a file' },
          options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'reject', name: 'Reject', kind: 'reject_once' }],
        } });
      } else {
        update('Hola ');
        update('Órbita');
        result(activePrompt, { stopReason: 'end_turn' });
        activePrompt = undefined;
      }
      break;
    case 'session/cancel':
      if (activePrompt) result(activePrompt, { stopReason: 'cancelled' });
      activePrompt = undefined;
      break;
    case 'session/close': result(message.id, {}); break;
    default:
      if (message.id === nextId && activePrompt) {
        if (message.result?.outcome?.optionId === 'allow') update('approved');
        result(activePrompt, { stopReason: 'end_turn' });
        activePrompt = undefined;
      }
  }
});
