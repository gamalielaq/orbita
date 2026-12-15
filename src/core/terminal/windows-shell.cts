import { access, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { TerminalFailure, TerminalProfile } from '../../shared/terminal-api.js';

export class TerminalFault extends Error {
  constructor(readonly code: TerminalFailure['code'], message: string) { super(message); }
}

const localPath = (path: string) => /^[A-Za-z]:[\\/]/.test(path) && !path.includes('\0');

export async function resolveWindowsShell(profile?: TerminalProfile, cwd?: string) {
  if (process.platform !== 'win32') throw new TerminalFault('SHELL_UNAVAILABLE', 'El motor de esta fase requiere Windows.');
  const requested = cwd ?? homedir();
  let directory: string;
  try {
    if (!localPath(requested)) throw new Error();
    directory = await realpath(requested);
    if (!localPath(directory) || !(await stat(directory)).isDirectory()) throw new Error();
  } catch { throw new TerminalFault('INVALID_CWD', 'Selecciona un directorio local existente con ruta absoluta.'); }

  const system = process.env.SystemRoot ?? '';
  const programs = [process.env.ProgramW6432, process.env.ProgramFiles];
  const candidates: Record<TerminalProfile, string[]> = {
    pwsh: programs.flatMap(path => path && localPath(path) ? [join(path, 'PowerShell', '7', 'pwsh.exe')] : []),
    powershell: localPath(system) ? [join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')] : [],
    cmd: localPath(system) ? [join(system, 'System32', 'cmd.exe')] : [],
  };
  for (const name of profile ? [profile] : ['pwsh', 'powershell', 'cmd'] as const) {
    for (const executable of candidates[name]) {
      try { await access(executable); }
      catch { continue; }
      return { profile: name, cwd: directory, executable, args: name === 'cmd' ? ['/d'] : ['-NoLogo', '-NoProfile'] };
    }
  }
  throw new TerminalFault('SHELL_UNAVAILABLE', 'No se encontró la shell solicitada en las ubicaciones admitidas.');
}
