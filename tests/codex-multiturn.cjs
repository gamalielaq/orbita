const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ChatHub } = require('../dist/desktop/src/core/agents/chat-hub.cjs');

async function run() {
  if (!process.argv.includes('--real-chat')) throw Error('Pass --real-chat to authorize two provider turns.');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-codex-multiturn-'));
  let wait;
  const events = [];
  const hub = new ChatHub(profile, () => null, event => {
    if (event.agent !== 'codex') return;
    events.push({ type: event.type, id: event.id, error: event.error, lines: event.lines?.length });
    if (event.type === 'done') wait?.(event);
  }, async () => profile);
  async function turn(model, text, id) {
    let timer;
    const done = new Promise((resolve, reject) => {
      wait = resolve;
      timer = setTimeout(() => reject(Error('No llegó un final en 120 segundos.')), 120000);
    });
    try {
      const state = await hub.action({ kind: 'send', agent: 'codex', space: 'test', model, text, ...(id ? { id } : {}) });
      if (state.error) throw Error(state.error);
      return await done;
    } finally { clearTimeout(timer); wait = undefined; }
  }
  try {
    const state = await hub.action({ kind: 'connect', agent: 'codex', space: 'test' });
    if (!state.connected) throw Error(state.error || 'Codex unavailable');
    const model = state.models.find(entry => entry.id === 'gpt-6.3-astra') ?? state.models.find(entry => entry.isDefault);
    if (!model) throw Error('No model available');
    const first = await turn(model.id, 'Respondé solo Hola.');
    const second = first.error ? null : await turn(model.id, 'Respondé solo Bien.', first.id);
    const history = (await hub.action({ kind: 'state', agent: 'codex', space: 'test' })).history;
    console.log(JSON.stringify({ model: model.id, events, first: { id: first.id, error: first.error },
      second: second && { id: second.id, error: second.error }, history: history.map(entry => entry.id) }));
    if (first.error || !second || second.error || first.id !== second.id) process.exitCode = 1;
  } finally {
    await hub.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
