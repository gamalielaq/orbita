import {test} from 'node:test';
import assert from 'node:assert/strict';
import { preferCompatible } from '../src/core/codex/installation.cjs';
import { parseChatAction } from '../src/shared/chat-api.js';
import { ChatIndex } from '../src/core/codex/chat-index.cjs';

test('compatible candidate and safe fallback', () => {
  const bad = { protocolSupported:false, appServerAvailable:true };
  const good = { protocolSupported:true, appServerAvailable:true };
  assert.equal(preferCompatible([bad,good]), good);
  assert.equal(preferCompatible([bad]), bad);
});
test('reject paths, empty messages, implicit grants and unscoped commands', () => {
  assert.ok(parseChatAction({kind:'send',space:'s',text:'Hola',model:'m'}));
  for(const action of [{kind:'send',space:'s',text:' ',model:'m'}, {kind:'send',space:'s',text:'Hola',model:'m',cwd:'x'}, {kind:'cancel'}, {kind:'approve',space:'s',id:'a'}])
    assert.equal(parseChatAction(action), null);
});
test('conversation ownership and isolated model preference', () => {
 const index = new ChatIndex(':memory:');
 index.put('s','c','user','cwd','t');
 index.select('s','c','m');
 assert.equal(index.list('b','c','user').length,0);
 assert.equal(index.list('s','c','other').length,0);
 assert.equal(index.list('s','c','user')[0]?.id,'t');
 assert.equal(index.model('s','c'),'m');
 index.remove('s');
 assert.equal(index.list('s','c','user').length,0);
 index.close();
});
