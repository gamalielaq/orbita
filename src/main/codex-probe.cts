import { app } from 'electron';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { runCodexProbe } from '../core/codex/probe.cjs';

// Separate, explicit development entry. Normal application startup never invokes Codex.
const profile = app.commandLine.getSwitchValue('user-data-dir');
const controller = new AbortController();
let settled = false;
app.on('before-quit', event => { if (!settled) { event.preventDefault(); controller.abort(); } });

async function main(): Promise<void> {
  if (app.isPackaged || !isAbsolute(profile) || !process.argv.includes('--codex-probe')) throw new Error('Inicia la prueba mediante npm run codex:probe con un perfil temporal.');
  await mkdir(profile, { recursive: true });
  app.setPath('userData', profile);
  await app.whenReady();
  const cwd = await mkdtemp(join(profile, 'codex-cwd-'));
  const deadline = setTimeout(() => controller.abort(), 150000);
  try {
    const result = await runCodexProbe(cwd, { signal: controller.signal, checkOnly: process.argv.includes('--check-only') });
    const files = await readdir(cwd);
    if (files.length) { result.status = 'failed'; result.failure = { code: 'CWD_CHANGED', message: 'La prueba dejó archivos en su directorio temporal.' }; }
    console.log(JSON.stringify({ kind: 'orbita-codex-probe', environment: { platform: process.platform, arch: process.arch, electron: process.versions.electron, node: process.versions.node }, cwdUnchanged: files.length === 0, ...result }));
    process.exitCode = result.status === 'passed' || result.status === 'checked' ? 0 : 1;
    if (result.exit?.closed !== false) await rm(cwd, { recursive: true, force: true });
  } finally { clearTimeout(deadline); }
}

void main().catch(() => {
  console.error('No se pudo completar el diagnóstico aislado de Codex.');
  process.exitCode = 1;
}).finally(() => {
  settled = true;
  // Coordinated cleanup has finished or reported explicit uncertainty in the report.
  // This entry never registers terminal/workspace lifecycle or creates a window.
  app.exit(process.exitCode === 1 ? 1 : 0);
});
