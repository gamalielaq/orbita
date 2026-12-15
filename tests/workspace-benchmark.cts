import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as wait } from 'node:timers/promises';
import { app } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';

const start = performance.now();
const profile = mkdtempSync(join(tmpdir(), 'orbita-benchmark-'));
app.setPath('userData', profile);
app.on('quit', () => { try { rmSync(profile, { recursive: true, force: true }); } catch {} });
const number = (key: string, fallback: number) => Math.max(1, Math.min(3600, Number(process.env[key]) || fallback));
const seconds = number('ORBITA_BENCH_SECONDS', 60);
const cycles = number('ORBITA_BENCH_CYCLES', 10);
const counts = process.env.ORBITA_BENCH_SOAK === '1' ? [4] : [1, 4, 8, 16];

async function until(check: () => Promise<boolean>, label: string, timeout = 12_000) {
  for (const end = Date.now() + timeout; Date.now() < end;) {
    if (await check()) return;
    await wait(35);
  }
  throw new Error(`No se verificó: ${label}`);
}
const p95 = (xs: number[]) => Math.round(xs.sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length * 0.95) - 1)] ?? 0);
const sample = () => {
  const metrics = app.getAppMetrics();
  return { cpu: Math.round(metrics.reduce((n, item) => n + item.cpu.percentCPUUsage, 0) * 10) / 10,
    mib: Math.round(metrics.reduce((n, item) => n + item.memory.workingSetSize, 0) / 1024) };
};

async function run() {
  await app.whenReady();
  registerUiProtocol();
  const window = createWindow();
  // Compute frame timings only on a visible foreground window.
  window.setAlwaysOnTop(true);
  registerDesktopIpc(() => window);
  registerWorkspaceIpc(profile, () => window);
  const manager = registerTerminalIpc();
  manager.allow(window.webContents, 'workspace');
  const contents = window.webContents;
  const errors: string[] = [];
  contents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
  const js = <T,>(source: string): Promise<T> => contents.executeJavaScript(source);
  const ids = () => js<string[]>(`Array.from(document.querySelectorAll('orbita-terminal-view[data-session-id]'), v=>v.dataset.sessionId)`);
  const quote = JSON.stringify;
  const command = (id: string, text: string) => js<{ ok: boolean }>(`window.desktop.terminal.write(${quote(id)}, ${quote(text + '\r')})`);
  async function create(count: number) {
    for (let index = 0; index < count; index++) {
      await js(`document.querySelector('button[title="Nueva terminal"]').click()`);
      await until(async () => (await ids()).length === index + 1, 'creación de vista');
    }
    await until(() => js(`Array.from(document.querySelectorAll('.terminal-view-status')).every(s=>s.textContent.includes('En ejecución'))`), 'vistas conectadas');
    const keys = await ids();
    assert.equal(new Set(keys).size, count);
    return keys;
  }
  async function closeAll() {
    await js(`document.querySelectorAll('.spatial-window-close').forEach(button=>button.click())`);
    await until(async () => manager.count === 0 && (await ids()).length === 0, 'cierre de escenarios');
  }

  try {
    await loadUi(window);
    window.focus();
    await until(() => js(`Boolean(document.querySelector('workspace-viewport:not([inert])'))`), 'inicio interactivo');
    const gpu = app.getGPUFeatureStatus();
    console.log(JSON.stringify({ startupMs: Math.round(performance.now() - start), electron: process.versions.electron,
      dpr: await js('devicePixelRatio'), gpu: { compositing: gpu.gpu_compositing, raster: gpu.rasterization }, initial: sample() }));
    for (const count of counts) {
      const keys = await create(count);
      // Production views own the ACKs. Observe the very same IPC stream without buffering terminal contents.
      await js(`(() => {
        const terminal=window.desktop.terminal;
        const states=Object.fromEntries(${quote(keys)}.map(id=>[id,{seq:0,next:0,tail:'',bad:0}]));
        window.bench={states, samples:[], started:0, latencies:[], stopped:false, expectedEcho:0};
        const b=window.bench;
        b.remove=terminal.onData(({id,sequence,data})=>{
          const scope=states[id]; if(!scope)return;
          if(scope.seq && sequence!==scope.seq+1) scope.bad++;
          scope.seq=sequence;
          const input=scope.tail+data;
          let consumed=0;
          for(const hit of input.matchAll(/q(\\d+)x(\\d+)z|resp(\\d+)fin/g)){
            if(hit[3]!==undefined){ if(+hit[3]===b.expectedEcho && b.started){b.latencies.push(performance.now()-b.started);b.started=0;} }
            else { if(${quote(keys)}[+hit[1]]!==id || +hit[2]!==scope.next)scope.bad++; scope.next++; }
            consumed=hit.index+hit[0].length;
          }
          scope.tail=input.slice(Math.max(consumed,input.length-32));
        });
        const previous=performance.now(); b.previous=previous;
      })()`);
      const idle = sample();
      const duration = count === 4 ? seconds : Math.min(5, seconds);
      const lines = duration * 10;
      for (const [index, id] of keys.entries()) {
        const script = `let i=0;const t=setInterval(()=>{console.log('q'+${index}+'x'+i+++'z');if(i===${lines}){clearInterval(t);setTimeout(()=>process.exit(),1500)}},100);require('readline').createInterface({input:process.stdin}).on('line',s=>console.log('resp'+s.trim()+'fin'));`;
        assert.equal((await command(id, `node -e "${script}"`)).ok, true);
      }
      await until(() => js('Object.values(window.bench.states).every(s=>s.next>0)'), 'salida concurrente');
      await js(`(() => {
        const b=window.bench; const viewport=document.querySelector('.workspace-viewport');
        const background=viewport.querySelector('.canvas-background');
        const frame=t=>{ if(b.stopped)return; if(b.samples.length<220000)b.samples.push(t-b.previous); b.previous=t; requestAnimationFrame(frame); };
        b.previous=performance.now();requestAnimationFrame(frame);
        let tick=0; b.timer=setInterval(()=>{
          const r=viewport.getBoundingClientRect();
          const sign=tick++%2===0?1:-1;
          background.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:sign*25,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
          viewport.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:sign>0?'ArrowLeft':'ArrowRight'}));
        },32);
      })()`);
      const load: ReturnType<typeof sample>[] = [];
      const active = keys.at(-1)!;
      await js(`Array.from(document.querySelectorAll('orbita-terminal-view')).find(el=>el.dataset.sessionId===${quote(active)}).querySelector('textarea').focus()`);
      for (let iteration = 1; iteration <= duration; iteration++) {
        load.push(sample());
        await js(`window.bench.expectedEcho=${iteration};window.bench.started=performance.now()`);
        await contents.insertText(String(iteration));
        contents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
        contents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
        await wait(1000);
      }
      await until(() => js(`Object.values(window.bench.states).every(s=>s.next===${lines})`), 'todas las líneas de cada sesión');
      const observed = await js<{ samples: number[]; latencies: number[]; bad: number }>(`(() => {
        const b=window.bench;b.stopped=true;clearInterval(b.timer);b.remove();
        return {samples:b.samples,latencies:b.latencies,bad:Object.values(b.states).reduce((n,s)=>n+s.bad,0)};
      })()`);
      assert.equal(observed.bad, 0);
      assert.ok(observed.samples.length >= duration * 5, 'Muestra inválida: Chromium no produjo suficientes frames en primer plano.');
      assert.ok(observed.latencies.length >= duration * 0.8, 'Muestra inválida: faltan respuestas de eco.');
      const averageCpu = Math.round(load.reduce((sum, point) => sum + point.cpu, 0) / load.length * 10) / 10;
      console.log(JSON.stringify({ count, seconds: duration, linesPerTerminal: lines, idle, averageCpu,
        peakMib: Math.max(...load.map(point => point.mib)), frameP95: p95(observed.samples), echoIpcP95: p95(observed.latencies), echoes: observed.latencies.length }));
      await closeAll();
    }
    for (let index = 0; index < cycles; index++) { await create(4); await closeAll(); }
    assert.equal(manager.count, 0);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ closeCycles: cycles, final: sample(), sessions: manager.count }));
  } finally { manager.closeAll(); window.destroy(); }
}

void run().then(() => app.exit(0), error => { console.error(error); app.exit(1); });
