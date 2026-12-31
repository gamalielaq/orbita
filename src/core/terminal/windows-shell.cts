import { access, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { TerminalFailure } from '../../shared/terminal-api.js';
import type { BuiltinProfile } from '../../shared/terminal-profiles.js';
import { inspectLocalDirectory } from '../filesystem/local-directory.cjs';

export class TerminalFault extends Error {
  constructor(readonly code: TerminalFailure['code'], message: string) { super(message); }
}

// Fixed startup configuration for the built-in Git Bash (--noprofile/--norc).
// No path or renderer data is interpolated into shell code; never sent to a live PTY.
export const GIT_BASH_PROMPT_COMMAND = String.raw`printf '\033]9;9;%s\007' "$(/usr/bin/cygpath -w -- "$PWD")"`;

const localPath = (path: string) => /^[A-Za-z]:[\\/]/.test(path) && !path.includes('\0');

export async function resolveTerminalDirectory(path?: string): Promise<string> {
  try { return (await inspectLocalDirectory(path ?? homedir(), true)).directory; }
  catch { throw new TerminalFault('INVALID_CWD', 'Selecciona un directorio local existente con ruta absoluta.'); }
}

export async function detectWindowsShells(): Promise<Map<BuiltinProfile, string>> {
  const detected = new Map<BuiltinProfile, string>();
  if (process.platform !== 'win32') return detected;
  const system = process.env.SystemRoot ?? '';
  const programs = [process.env.ProgramW6432, process.env.ProgramFiles];
  const candidates: Record<BuiltinProfile, string[]> = {
    pwsh: programs.flatMap(path => path && localPath(path) ? [join(path, 'PowerShell', '7', 'pwsh.exe')] : []),
    powershell: localPath(system) ? [join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')] : [],
    cmd: localPath(system) ? [join(system, 'System32', 'cmd.exe')] : [],
    gitbash: programs.flatMap(path => path && localPath(path) ? [join(path, 'Git', 'bin', 'bash.exe')] : []),
  };
  for (const name of ['pwsh', 'powershell', 'cmd', 'gitbash'] as const) {
    for (const executable of candidates[name]) {
      try { await access(executable); if (!(await stat(executable)).isFile()) continue; }
      catch { continue; }
      detected.set(name, executable); break;
    }
  }
  return detected;
}

export async function resolveWindowsShell(profile?: BuiltinProfile, cwd?: string) {
  const directory = await resolveTerminalDirectory(cwd);
  const detected = await detectWindowsShells();
  const resolved = profile ?? detected.keys().next().value;
  const executable = resolved && detected.get(resolved);
  if (!resolved || !executable) throw new TerminalFault('SHELL_UNAVAILABLE', 'La shell seleccionada no está disponible. Elige otra para reintentar.');
  return { profile: resolved, cwd: directory, executable, args: resolved === 'cmd' ? ['/d'] : resolved === 'gitbash' ? ['--noprofile', '--norc', '-i'] : ['-NoLogo', '-NoProfile'] };
}

export async function resolveProfileExecutable(path: string): Promise<string> {
  try {
    if (process.platform !== 'win32' || !/^[A-Z]:[\\/][^:\x00-\x1f\x7f]+\.exe$/i.test(path)) throw new Error();
    const executable = await realpath(path);
    if (!/^[A-Z]:[\\/][^:\x00-\x1f\x7f]+\.exe$/i.test(executable) || /[\\/](?:cmd|command)\.exe$/i.test(executable) || !(await stat(executable)).isFile()) throw new Error();
    return executable;
  } catch { throw new TerminalFault('SHELL_UNAVAILABLE', 'Selecciona un ejecutable local .exe disponible. Para CMD, usa el perfil integrado.'); }
}
