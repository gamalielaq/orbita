import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, type BrowserWindow } from 'electron';

const profile = mkdtempSync(join(tmpdir(), 'orbita-v02-bench-'));
app.setPath('userData', profile);
app.on('before-quit', event => event.preventDefault());
const created = once(app, 'browser-window-created');
process.argv.push('--workspace');
require('../src/main/index.cjs');
const report = resolve('dist/release-0.2.0-validation');
async function until<T>(read: () => Promise<T>, check: (value: T) => boolean, label: string): Promise<T> {
  for (const end = Date.now() + 30000; Date.now() < end;) { const value = await read(); if (check(value)) return value; await delay(50); }
  throw new Error(label);
}
const sample = () => {
  const metrics = app.getAppMetrics();
  return { cpu: metrics.reduce((sum, item) => sum + item.cpu.percentCPUUsage, 0), mib: metrics.reduce((sum, item) => sum + item.memory.workingSetSize, 0) / 1024 };
};
let window: BrowserWindow | undefined;
async function run(): Promise<void> {
  [, window] = await created as [unknown, BrowserWindow];
  const contents = window.webContents;
  contents.setBackgroundThrottling(false);
  if (!contents.getURL() || contents.isLoadingMainFrame()) await once(contents, 'did-finish-load');
  const js = <T,>(code: string): Promise<T> => contents.executeJavaScript(code);
  const quote = JSON.stringify;
  const active = () => js<string>(`document.querySelector('.workspace-slot:not([inert])')?.dataset.workspaceId`);
  const ids = () => js<string[]>(`[...document.querySelectorAll('.workspace-slot:not([inert]) orbita-terminal-view[data-session-id]')].map(e=>e.dataset.sessionId)`);
  const click = async (selector: string) => { await js(`document.querySelector(${quote(selector)}).click()`); await delay(100); };
  await until(() => js(`!!document.querySelector('.workspace-slot:not([inert]) workspace-viewport:not([inert])')`), Boolean, 'workspace listo');
  const first = await active();
  await click('.workspace-switch-trigger');
  await js(`{const e=document.querySelector('#workspace-name-input');e.value='Benchmark B';e.dispatchEvent(new Event('input',{bubbles:true}))}`);
  await click('.workspace-switch-panel button[type=submit]');
  const second = await until(active, id => !!id && id !== first, 'workspace B');
  const switchTo = async (id: string) => {
    await click('.workspace-switch-trigger');
    // The choice identity is a label in UI, not a persisted process reference.
    const name = id === first ? 'Principal' : 'Benchmark B';
    await js(`[...document.querySelectorAll('.workspace-choice')].find(e=>e.textContent.includes(${quote(name)})).click()`);
    await until(active, current => current === id, 'alternancia');
  };
  await switchTo(first);
  const results: unknown[] = [];
  for (const count of [1, 4, 8]) {
    for (let index = 0; index < count; index++) {
      await js(`{const e=document.querySelector('.workspace-slot:not([inert]) select.terminal-profile');e.value='cmd';e.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.workspace-slot:not([inert]) button[title="Nueva terminal"]').click()}`);
      await until(ids, value => value.length === index + 1, 'PTY');
    }
    const keys = await ids();
    const states = () => js(`Promise.all(${quote(keys)}.map(id=>window.desktop.terminal.getState(id).then(r=>r.value)))`);
    const before = await states();
    await delay(1000); const idle = sample();
    await js(`window.benchmark={states:Object.fromEntries(${quote(keys)}.map(id=>[id,{next:0,tail:'',bad:0}])),frames:[],previous:performance.now(),stop:false};
      window.benchmark.remove=window.desktop.terminal.onData(({id,data})=>{const s=window.benchmark.states[id];if(!s)return;const text=s.tail+data;let end=0;for(const hit of text.matchAll(/V02_SEQ:(\\d+):(\\d+);/g)){if(${quote(keys)}[+hit[1]]!==id||+hit[2]!==s.next)s.bad++;s.next++;end=hit.index+hit[0].length;}s.tail=text.slice(Math.max(end,text.length-40));});
      {const loop=t=>{const b=window.benchmark;if(b.stop)return;b.frames.push(t-b.previous);b.previous=t;requestAnimationFrame(loop)};requestAnimationFrame(loop)}`);
    for (const [index, id] of keys.entries()) {
      const script = `for($i=0;$i -lt 100;$i++){[Console]::WriteLine('V02_SEQ:${index}:'+$i+';');Start-Sleep -Milliseconds 100}`;
      const command = 'powershell.exe -NoLogo -NoProfile -EncodedCommand ' + Buffer.from(script, 'utf16le').toString('base64') + '\r';
      const result = await js<{ ok: boolean }>(`window.desktop.terminal.write(${quote(id)},${quote(command)})`); assert.equal(result.ok, true);
    }
    const load: ReturnType<typeof sample>[] = [];
    const switchingMs: number[] = [];
    for (let round = 0; round < 6; round++) {
      const start = performance.now(); await switchTo(second); await delay(250); await switchTo(first);
      switchingMs.push(performance.now() - start); load.push(sample()); await delay(350);
      assert.deepEqual(await ids(), keys);
    }
    await until(() => js<number[]>(`Object.values(window.benchmark.states).map(s=>s.next)`), values => values.every(value => value === 100), '100 líneas por terminal, incluidas ocultas');
    const evidence = await js<{ bad: number; frames: number[] }>(`(()=>{const b=window.benchmark;b.stop=true;b.remove();return {bad:Object.values(b.states).reduce((n,s)=>n+s.bad,0),frames:b.frames}})()`);
    assert.equal(evidence.bad, 0); assert.deepEqual(await states(), before, 'alternancia conserva ID/cwd/cuadrícula');
    const ordered = evidence.frames.sort((a, b) => a - b);
    results.push({ count, idle, samples: load, averageCpu: load.reduce((n, point) => n + point.cpu, 0) / load.length,
      peakMib: Math.max(...load.map(point => point.mib)), switchRoundtripMs: switchingMs,
      frameP95Ms: ordered[Math.ceil(ordered.length * .95) - 1], outputLinesPerTerminal: 100, lostOrMisroutedLines: evidence.bad, sameSessionsAndGrid: true });
    await js(`document.querySelectorAll('.workspace-slot:not([inert]) .spatial-window-close').forEach(e=>e.click())`);
    await until(ids, value => value.length === 0, 'cierre'); await delay(1500);
  }
  await mkdir(report, { recursive: true });
  await writeFile(join(report, 'benchmark.json'), JSON.stringify({ platform: process.platform, electron: process.versions.electron, profile,
    method: 'Production Main, isolated userData; 100 lines/PTY, 6 workspace roundtrips; CPU/RSS Electron only, excludes shell processes; no universal performance threshold', results }, null, 2));
  console.log('Benchmark 1/4/8 PTY: identidades/cuadrículas y 100 líneas por sesión preservadas.');
  const closed = once(window, 'closed'); window.close(); await closed; await delay(1500);
}
void run().then(() => app.exit(0), error => { console.error(error); window?.destroy(); app.exit(1); });
