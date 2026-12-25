import { execFile } from 'node:child_process';
import { open, realpath, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { resolveAgentInvocation } from '../terminal/agent-launcher.cjs';

export class CodexFault extends Error {
  constructor(readonly code: string, message: string, readonly rpcCode?: number) { super(message); }
}

export interface CodexInstallation {
  readonly executable: string;
  readonly launcher: string;
  readonly source: 'native' | 'npm';
  readonly version: string;
  readonly appServerAvailable: boolean;
  readonly protocolSupported: boolean;
}

const local = (path: string) => /^[a-z]:[\\/][^:\x00-\x1f\x7f]*$/i.test(path) && path.length <= 4096;
const within = (root: string, file: string) => { const path = relative(root, file); return !!path && !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`); };

async function manifest(path: string): Promise<Record<string, unknown>> {
  const handle = await open(path, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 128 * 1024) throw new Error();
    const bytes = Buffer.alloc(info.size + 1);
    const read = await handle.read(bytes, 0, bytes.length, 0);
    if (read.bytesRead !== info.size) throw new Error();
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, read.bytesRead)));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } finally { await handle.close(); }
}

async function nativeFile(root: string, candidate: string): Promise<string | null> {
  try {
    const file = await realpath(candidate);
    return local(file) && within(await realpath(root), file) && /\.exe$/i.test(file) && (await stat(file)).isFile() ? file : null;
  } catch { return null; }
}

/** Resolve the installed native payload; never execute npm/PowerShell/cmd wrappers. */
async function npmBinary(entry: string): Promise<string | null> {
  const root = dirname(dirname(entry));
  const target = process.arch === 'x64' ? 'x86_64-pc-windows-msvc' : 'aarch64-pc-windows-msvc';
  const platformPackage = `@openai/codex-win32-${process.arch}`;
  const pkg = await manifest(join(root, 'package.json'));
  if (pkg['name'] !== '@openai/codex') return null;
  try {
    // resolve() reads package metadata only; it does not import or execute the CLI.
    const platformRoot = dirname(createRequire(entry).resolve(`${platformPackage}/package.json`));
    const platform = await manifest(join(platformRoot, 'package.json'));
    if (platform['name'] === '@openai/codex' && Array.isArray(platform['os']) && platform['os'].includes('win32') &&
        Array.isArray(platform['cpu']) && platform['cpu'].includes(process.arch)) {
      const found = await nativeFile(platformRoot, join(platformRoot, 'vendor', target, 'bin', 'codex.exe'));
      if (found) return found;
    }
  } catch { /* Older npm packages carry vendor directly. */ }
  return nativeFile(root, join(root, 'vendor', target, 'bin', 'codex.exe'));
}

function inspectCommand(executable: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(executable, args, { cwd, shell: false, windowsHide: true, timeout: 8000, maxBuffer: 128 * 1024, encoding: 'utf8' }, (error, stdout) => {
      if (!error) return resolve(stdout);
      reject(new CodexFault('INACCESSIBLE', 'Codex no es accesible o no completó la comprobación en ocho segundos.'));
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end();
  });
}

export function preferCompatible<T extends Pick<CodexInstallation,'protocolSupported'|'appServerAvailable'>>(items: T[]) {
  return items.find(i => i.protocolSupported && i.appServerAvailable) ?? items[0];
}
export async function detectCodex(cwd: string, path = process.env.PATH ?? '', manual?:string):Promise<CodexInstallation|null> {
  if (manual) {
    if (!local(manual) || basename(manual).toLowerCase() !== 'codex.exe') throw new CodexFault('INACCESSIBLE','Seleccione codex.exe.');
    const file=await realpath(manual);
    if(!local(file)||basename(file).toLowerCase()!=='codex.exe'||!(await stat(file)).isFile())throw new CodexFault('INACCESSIBLE','Ejecutable no válido.');
    return inspect(file,file,cwd);
  }
  const initial = await resolveDefault(cwd,path);
  if (initial?.protocolSupported && initial.appServerAvailable) return initial;
  const directories = new Set(path.split(delimiter).filter(p=>local(p)&&basename(p).toLowerCase()==='npm'));
  if (process.env.APPDATA && local(process.env.APPDATA)) directories.add(join(process.env.APPDATA,'npm'));
  for(const directory of [...directories].slice(0,8)){
    const alternate = await resolveDefault(cwd,directory + delimiter + path).catch(()=>null);
    if (alternate?.appServerAvailable && alternate.protocolSupported) return preferCompatible(initial ? [initial,alternate] : [alternate]) ?? null;
  }
  return initial;
}

async function resolveDefault(cwd: string, path: string): Promise<CodexInstallation | null> {
  if (process.platform !== 'win32' || !['x64', 'arm64'].includes(process.arch)) throw new CodexFault('UNSUPPORTED_PLATFORM', 'La prueba inicial requiere Windows x64 o ARM64.');
  const npm = process.env.APPDATA && local(process.env.APPDATA) ? join(process.env.APPDATA, 'npm') : null;
  const searchPath = [path, ...(npm ? [npm] : [])].join(delimiter);
  const found = await resolveAgentInvocation('codex', undefined, searchPath);
  let executable: string | null = found?.mode === 'exe' ? found.executable : null;
  let launcher = found?.args[0] ?? found?.executable ?? '';
  if (found?.mode === 'npm') executable = await npmBinary(found.args[0]);
  // A GUI may inherit PATH without node.exe. Native npm payloads don't require Node.
  if (!found) {
    for (const directory of searchPath.split(delimiter).map(value => value.trim().replace(/^"(.*)"$/, '$1')).filter(local).slice(0, 128)) {
      try {
        const entry = await realpath(join(directory, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'));
        executable = await npmBinary(entry);
        if (executable) { launcher = entry; break; }
      } catch { /* Continue through absolute PATH entries only. */ }
    }
  }
  if (!executable) {
    if (found) throw new CodexFault('INACCESSIBLE', 'Se encontró el lanzador de Codex, pero falta su binario nativo reconocido.');
    return null;
  }
  if (basename(executable).toLowerCase() !== 'codex.exe') throw new CodexFault('INACCESSIBLE', 'El ejecutable detectado no es codex.exe.');
  return inspect(executable,launcher,cwd);
}
async function inspect(executable:string,launcher:string,cwd:string):Promise<CodexInstallation> {
  const output = await inspectCommand(executable, ['--version'], cwd);
  const version = /^codex-cli (\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\s*$/.exec(output.trim())?.[1];
  if (!version) throw new CodexFault('UNSUPPORTED_VERSION', 'Codex no devolvió una versión reconocida.');
  let appServerAvailable = false;
  try { appServerAvailable = /--listen/.test(await inspectCommand(executable, ['app-server', '--help'], cwd)); }
  catch { /* Preserve detected installation even when app-server is unavailable. */ }
  return { executable, launcher, source: launcher === executable ? 'native' : 'npm', version, appServerAvailable,
    protocolSupported: /^0\.166\.\d+$/.test(version) };
}
