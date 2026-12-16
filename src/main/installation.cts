import { app } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { copyFile, readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { validateWorkspace } from '../core/persistence/workspace-store.cjs';

export function installerStartup(): boolean {
  app.setAppUserModelId('com.squirrel.orbita.Orbita');
  if (!app.isPackaged || process.platform !== 'win32') return false;
  const event = process.argv[1];
  if (!['--squirrel-install', '--squirrel-updated', '--squirrel-uninstall', '--squirrel-obsolete'].includes(event ?? '')) return false;
  if (event === '--squirrel-obsolete') { app.quit(); return true; }
  const operation = event === '--squirrel-uninstall' ? '--removeShortcut=' : '--createShortcut=';
  const child = spawn(join(dirname(process.execPath), '..', 'Update.exe'), [operation + basename(process.execPath)], { windowsHide: true });
  child.once('error', () => app.quit());
  child.once('close', () => app.quit());
  return true;
}

export async function configureStorage(): Promise<void> {
  const override = app.commandLine.getSwitchValue('user-data-dir');
  if (override && !isAbsolute(override)) throw new Error('--user-data-dir requiere una ruta absoluta.');
  const current = app.getPath('userData');
  const defaults = [join(app.getPath('appData'), app.name), join(app.getPath('appData'), 'workspace-espacial')];
  const directory = override || (app.isPackaged ? join(app.getPath('appData'), 'Orbita') : defaults.includes(current) ? join(app.getPath('appData'), 'Orbita-development') : current);
  mkdirSync(directory, { recursive: true });
  app.setPath('userData', directory);
  // One-time, validated migration of the former development layout; never Chromium data or secrets.
  if (override || (!app.isPackaged && directory === current) || existsSync(join(directory, 'workspace.json')) || existsSync(join(directory, 'workspace.json.bak'))) return;
  const source = join(app.getPath('appData'), 'workspace-espacial', 'workspace.json');
  try {
    validateWorkspace(JSON.parse(await readFile(source, 'utf8')) as unknown);
    await copyFile(source, join(directory, 'workspace.json'), 1 /* COPYFILE_EXCL */);
  } catch { /* No usable legacy layout: normal first start, source untouched. */ }
}
