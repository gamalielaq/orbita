import {registerChat} from '../src/main/chat-ipc.cjs';
import type {ChatAction,ChatState} from '../src/shared/chat-api.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow, protocol } from 'electron';
import { registerAssistantIpc } from '../src/main/assistant-ipc.cjs';
import { catalogFailure, type CodexModelsResult } from '../src/shared/assistant-api.js';

const profile = mkdtempSync(join(tmpdir(), 'orbita-assistant-ipc-'));
app.setPath('userData', profile);
const report = resolve('dist/assistant-models');
let controller: ReturnType<typeof registerAssistantIpc> | undefined;
let owner: BrowserWindow | null = null;
const windows: BrowserWindow[] = [];
let calls = 0, aborted = 0;
let mode: 'ready' | 'pending' | 'failure' = 'ready';
let complete: ((value: CodexModelsResult) => void) | undefined;
const catalog: CodexModelsResult = { ok: true, models: [{ id: 'real-id', model: 'real-model', name: 'Modelo real', description: 'Metadatos públicos', isDefault: true }] };

async function until(check: () => boolean, label: string): Promise<void> {
  for (const end = Date.now() + 10000; Date.now() < end;) { if (check()) return; await delay(20); }
  throw new Error(label);
}

async function run(): Promise<void> {
  await app.whenReady();
  protocol.handle('workspace', () => new Response('<!doctype html><title>IPC fixture</title>', { headers: { 'Content-Type': 'text/html' } }));
  const create = () => {
    const window = new BrowserWindow({ show: false, webPreferences: { preload: resolve('tests/fixtures/assistant-ipc-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
    windows.push(window); return window;
  };
  owner = create();
  controller = registerAssistantIpc(() => owner, async signal => {
    calls++;
    if (mode === 'failure') throw new Error('SECRET');
    if (mode === 'ready') return catalog;
    return new Promise<CodexModelsResult>(resolve => {
      complete = resolve;
      signal.addEventListener('abort', () => { aborted++; setTimeout(() => resolve(catalogFailure('CANCELLED')), 30); }, { once: true });
    });
  });
  const window = owner;
  const invoke = (args = '') => window.webContents.executeJavaScript(`window.catalogTest.invoke(${args})`) as Promise<CodexModelsResult>;
  const reload = async () => { const loaded = once(window.webContents, 'did-finish-load'); window.webContents.reload(); await loaded; };
  await window.loadURL('workspace://app/');
  let decision:boolean|undefined;
  let confirmations=0;
  const bridge=registerChat(profile,()=>owner,space=>space==='s'?'p':undefined,async()=>profile,{
    id:'fixture',name:'Fixture',account:'Fixture',catalog:false,
    async session(_,visit){
      await visit({identity:'local',executable:'mock',models:[],version:'1',
        async open(){return 'thread';},async read(){return [];},
        async send(job,_id,_model,_input,emit){
          await new Promise<void>(resolve=>{
            job.decide=(id,allow)=>{if(id==='request'){decision=allow;resolve();}};
            emit({type:'approval',detail:'fixture only',request:'request'});
          });
          emit({type:'done'});
        }});
    }
  },async()=>{confirmations++;return true;});
  const action=(cmd:ChatAction)=>window.webContents.executeJavaScript(`window.catalogTest.chat(${JSON.stringify(cmd)})`) as Promise<ChatState>;
  assert.ok((await action({kind:'connect',space:'s'})).connected);
  assert.ok((await action({kind:'send',space:'s',model:'default',text:'fixture',tools:true})).running.length);
  await until(()=>bridge.chat.count()>0,'turno');
  await delay(150);
  const approve={kind:'decide',space:'s',request:'request',id:'thread',allow:true} as const;
  assert.ok((await action({...approve,space:'foreign'})).error);
  assert.ok((await action({...approve,request:'invalid'})).error);
  await action(approve);
  await until(()=>decision===true,'aprobación del propietario');
  assert.ok((await action(approve)).error);
  assert.equal(confirmations,2);
  await bridge.shutdown();
  console.log('PASS assistant approval IPC (fixture)');
  assert.equal(calls, 0, 'no consulta automática');
  assert.equal((await invoke('"argumento"')).ok, false);
  assert.equal(calls, 0);
  const foreign = create(); await foreign.loadURL('workspace://app/');
  assert.deepEqual(await foreign.webContents.executeJavaScript('window.catalogTest.invoke()'), catalogFailure('UNAUTHORIZED'));
  assert.equal(calls, 0);
  assert.deepEqual(await invoke(), catalog);
  assert.deepEqual(await invoke(), catalog);
  assert.equal(calls, 1, 'caché por documento');

  await reload(); mode = 'pending';
  const requests = window.webContents.executeJavaScript('Promise.all(Array.from({length: 8}, () => window.catalogTest.invoke()))') as Promise<CodexModelsResult[]>;
  await until(() => calls === 2, 'single flight');
  await delay(60); assert.equal(calls, 2);
  complete!(catalog);
  const results = await requests;
  assert.equal(results.filter(result => result.ok).length, 6);
  assert.equal(results.filter(result => !result.ok && result.code === 'BUSY').length, 2);

  await reload(); mode = 'failure';
  const failed = await invoke(); assert.deepEqual(failed, catalogFailure('FAILED'));
  assert.doesNotMatch(JSON.stringify(failed), /SECRET/);
  const afterFailure = calls; await invoke(); assert.equal(calls, afterFailure, 'fallos también acotados');

  await window.loadURL('workspace://app/?workspace-demo=1');
  assert.deepEqual(await invoke(), catalogFailure('UNAUTHORIZED'));
  await window.loadURL('workspace://app/'); mode = 'pending';
  const old = invoke().catch(() => null);
  await until(() => !!complete && calls > afterFailure, 'consulta anterior');
  await reload();
  await until(() => aborted === 1, 'cancelar al navegar');
  await old; await delay(50);
  mode = 'ready'; assert.deepEqual(await invoke(), catalog);

  await reload(); mode = 'pending';
  const beforeShutdown = calls;
  const closing = invoke();
  await until(() => calls > beforeShutdown, 'consulta al cerrar');
  await controller.shutdown();
  assert.equal(aborted, 2);
  assert.deepEqual(await closing, catalogFailure('CANCELLED'));
  assert.deepEqual(await invoke(), catalogFailure('CANCELLED'));
  await mkdir(report, { recursive: true });
  await writeFile(join(report, 'ipc.json'), JSON.stringify({ ownWindowAndUrl: true, invalidArgsDenied: true, noAutomaticQuery: true, singleFlight: true,
    boundedPending: true, cachePerDocument: true, navigationCancels: true, shutdownDrained: true, sanitizedErrors: true }, null, 2));
  console.log('PASS assistant catalog IPC');
}

app.on('window-all-closed', () => {});
void run().then(async () => {
  await controller?.shutdown();
  for (const window of windows) if (!window.isDestroyed()) window.destroy();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
  app.exit(0);
}, async error => {
  console.error(error); await controller?.shutdown();
  for (const window of windows) if (!window.isDestroyed()) window.destroy();
  app.exit(1);
});
