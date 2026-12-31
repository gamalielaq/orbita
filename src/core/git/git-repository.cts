import { execFile } from 'node:child_process';
import { access, lstat, realpath } from 'node:fs/promises';
import { delimiter, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { GitBranch, GitFailureCode, GitSnapshot, GitSwitchRequest, GitWorktree, GitWorktreeRequest } from '../../shared/git-api.js';
import { inspectLocalDirectory } from '../filesystem/local-directory.cjs';

export class GitFault extends Error {
  constructor(readonly code: GitFailureCode, message: string) { super(message); }
}

const failure = () => new GitFault('GIT_FAILURE', 'Git no pudo completar la operación. Vuelve a comprobar el repositorio.');
const missing = () => new GitFault('UNAVAILABLE', 'No se encontró Git en el PATH del sistema.');
const blockedConfig = () => new GitFault('UNSUPPORTED', 'El repositorio usa filtros Git configurados; inspección y cambio de rama no disponibles en Órbita.');

async function findGit(): Promise<string> {
  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    const directory = entry.replace(/^"(.*)"$/, '$1');
    if (!isAbsolute(directory) || (process.platform === 'win32' && !/^[A-Za-z]:[\\/]/.test(directory))) continue;
    const executable = join(directory, process.platform === 'win32' ? 'git.exe' : 'git');
    try { await access(executable); return executable; } catch { /* Continue through trusted PATH entries. */ }
  }
  throw missing();
}

function runner(executable: string) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, { LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_ALLOW_PROTOCOL: '' });
  const config = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'submodule.recurse=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false'];
  return (cwd: string, args: string[], accepted: readonly number[] = [], input?: string) => new Promise<{ code: number; stdout: string; stderr: string }>((done, reject) => {
    const child = execFile(executable, [...config, ...args], { cwd, env, shell: false, windowsHide: true, timeout: 7000, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (!error) return done({ code: 0, stdout, stderr });
      if (typeof error.code === 'number' && accepted.includes(error.code)) return done({ code: error.code, stdout, stderr });
      reject(error.code === 'ENOENT' ? missing() : failure());
    });
    child.stdin?.on('error', () => { /* execFile reports errors and exit. */ });
    child.stdin?.end(input);
  });
}

async function checkFilters(git: ReturnType<typeof runner>, root: string, target?: string): Promise<void> {
  const filter = await git(root, ['config', '--name-only', '--get-regexp', '^filter\.'], [1]);
  if (filter.code === 1) return;
  // Git for Windows configures LFS for all repos. Look for its use on actual
  // paths instead of rejecting every repository on that installation.
  if (filter.stdout.split(/\r?\n/).some(key => key && !/^filter\.lfs\.(?:clean|smudge|process|required)$/.test(key))) throw blockedConfig();
  const paths = target ? await git(root, ['ls-tree', '-r', '--name-only', '-z', target]) : await git(root, ['ls-files', '-z']);
  if (!paths.stdout) return;
  const attributes = await git(root, ['check-attr', ...(target ? [`--source=${target}`] : []), '--stdin', '-z', 'filter'], [], paths.stdout);
  if (attributes.stdout.split('\0').some((value, i) => i % 3 === 2 && value !== 'unspecified' && value !== 'unset')) throw blockedConfig();
}

function parseStatus(output: string): Pick<GitSnapshot, 'branch' | 'oid' | 'upstream' | 'ahead' | 'behind' | 'staged' | 'unstaged' | 'untracked' | 'conflicts'> {
  let branch: string | null = null, oid: string | null = null, upstream: string | null = null;
  let ahead: number | null = null, behind: number | null = null, staged = 0, unstaged = 0, untracked = 0, conflicts = 0;
  for (const record of output.split('\0')) {
    if (record.startsWith('# branch.head ')) { const name = record.slice(14); branch = name === '(detached)' ? null : name; }
    else if (record.startsWith('# branch.oid ')) { const head = record.slice(13); if (isOid(head)) oid = head; }
    else if (record.startsWith('# branch.upstream ')) upstream = record.slice(18);
    else if (record.startsWith('# branch.ab ')) {
      const match = /^# branch\.ab \+(\d+) -(\d+)$/.exec(record);
      if (match) { ahead = Number(match[1]); behind = Number(match[2]); }
    } else if (record.startsWith('? ')) untracked++;
    else if (record.startsWith('u ')) conflicts++;
    else if (record.startsWith('1 ')) { if (record[2] !== '.') staged++; if (record[3] !== '.') unstaged++; }
  }
  return { branch, oid, upstream, ahead, behind, staged, unstaged, untracked, conflicts };
}

export const isOid = (value: unknown): value is string => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const cleanOutput = (value: string) => value.replace(/\r?\n$/, '');
const comparePath = (path: string) => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const contains = (parent: string, child: string) => {
  const delta = relative(comparePath(parent), comparePath(child));
  return !delta || (!isAbsolute(delta) && delta !== '..' && !delta.startsWith(`..${sep}`));
};
const stale = () => new GitFault('STALE', 'El repositorio cambió. Actualiza el estado y vuelve a confirmar.');
const invalidWorktree = () => new GitFault('INVALID_ARGUMENT', 'El nombre, rama o destino del worktree no es válido.');
export const validWorktreeFolder = (name: string) => /^(?!\.{1,2}$)[^<>:"/\\|?*\x00-\x1f\x7f]{1,120}$/.test(name) &&
  !/[. ]$/.test(name) && !/^\s/.test(name) && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name) && name.toLowerCase() !== '.git';

function parseWorktrees(output: string): GitWorktree[] {
  const records: GitWorktree[] = [];
  let fields = new Map<string, string>();
  const flush = () => {
    if (!fields.size) return;
    const directory = fields.get('worktree');
    const oid = fields.get('HEAD');
    const branch = fields.get('branch');
    if (!directory || !isAbsolute(directory) || /[\x00-\x1f\x7f]/.test(directory) || (branch && !branch.startsWith('refs/heads/'))) throw failure();
    records.push({ directory, oid: isOid(oid) && !/^0+$/.test(oid) ? oid : null, branch: branch?.slice(11) ?? null,
      primary: records.length === 0 && !fields.has('bare'), bare: fields.has('bare'), locked: fields.has('locked'), prunable: fields.has('prunable') });
    fields = new Map();
  };
  for (const record of output.split('\0')) {
    if (!record) { flush(); continue; }
    const index = record.indexOf(' ');
    fields.set(index < 0 ? record : record.slice(0, index), index < 0 ? '' : record.slice(index + 1));
  }
  flush();
  if (!records.length || records.length > 256) throw new GitFault('UNSUPPORTED', 'El repositorio supera el límite de worktrees o su listado no es válido.');
  return records;
}

export class GitRepository {
  private readonly mutations = new Set<string>();
  constructor(private readonly locate = findGit) {}

  private async exclusive<T>(commonDir: string, operation: () => Promise<T>): Promise<T> {
    const key = comparePath(commonDir);
    if (this.mutations.has(key)) throw new GitFault('BUSY', 'Ya hay una operación pendiente en ese repositorio.');
    this.mutations.add(key);
    try { return await operation(); }
    finally { this.mutations.delete(key); }
  }

  private async inspectWith(git: ReturnType<typeof runner>, cwd: string): Promise<GitSnapshot> {
    const version = /^git version (\S+)/.exec((await git(cwd, ['--version'])).stdout)?.[1];
    if (!version || !/^2\.(?:[3-9][0-9]|[1-9][0-9]{2,})\./.test(version)) throw new GitFault('UNSUPPORTED', 'Se requiere Git 2.30 o posterior de la serie 2.x.');
    const probe = await git(cwd, ['rev-parse', '--is-bare-repository', '--is-inside-work-tree'], [128]);
    if (probe.code) {
      if (probe.stderr.includes('not a git repository')) throw new GitFault('NOT_REPOSITORY', 'El proyecto no está dentro de un repositorio Git.');
      throw failure();
    }
    if (!/^false\r?\ntrue\r?\n$/.test(probe.stdout)) throw new GitFault('UNSUPPORTED', 'Git no tiene un árbol de trabajo compatible para este proyecto.');
    const rawRoot = cleanOutput((await git(cwd, ['rev-parse', '--show-toplevel'])).stdout);
    if (!isAbsolute(rawRoot) || /[\r\n\0]/.test(rawRoot)) throw failure();
    const root = await realpath(rawRoot).catch(() => { throw failure(); });
    const rawGitDir = cleanOutput((await git(root, ['rev-parse', '--path-format=absolute', '--absolute-git-dir'])).stdout);
    const rawCommonDir = cleanOutput((await git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).stdout);
    if (!isAbsolute(root) || !isAbsolute(rawGitDir) || !isAbsolute(rawCommonDir) || /[\r\n\0]/.test(root + rawGitDir + rawCommonDir)) throw failure();
    const gitDir = await realpath(rawGitDir).catch(() => { throw failure(); });
    const commonDir = await realpath(rawCommonDir).catch(() => { throw failure(); });
    await checkFilters(git, root);
    const [status, refs, superproject, worktrees] = await Promise.all([
      git(root, ['status', '--porcelain=v2', '-z', '--branch', '--no-renames', '--untracked-files=normal', '--ignore-submodules=all']),
      git(root, ['for-each-ref', '--count=1001', '--format=%(refname)%00%(objectname)%00%(worktreepath)%00%(symref)%00', 'refs/heads/', 'refs/remotes/']),
      git(root, ['rev-parse', '--show-superproject-working-tree']),
      git(root, ['worktree', 'list', '--porcelain', '-z']),
    ]);
    const branches: GitBranch[] = [];
    for (const line of refs.stdout.split(/\r?\n/).filter(Boolean)) {
      const [ref, oid, worktree, symref, end] = line.split('\0');
      const remote = ref.startsWith('refs/remotes/');
      const prefix = remote ? 'refs/remotes/' : 'refs/heads/';
      if (!ref.startsWith(prefix) || !isOid(oid) || end !== '') throw failure();
      if (!symref) branches.push({ name: ref.slice(prefix.length), oid, worktree: worktree || null, remote });
    }
    if (branches.length > 1000) throw new GitFault('UNSUPPORTED', 'El repositorio supera el límite de 1.000 ramas y referencias remotas.');
    return { root, gitDir, commonDir, version, ...parseStatus(status.stdout), submodule: !!superproject.stdout.trim(), branches, worktrees: parseWorktrees(worktrees.stdout) };
  }

  async inspect(cwd: string): Promise<GitSnapshot> { return this.inspectWith(runner(await this.locate()), cwd); }

  async resolveRoot(cwd: string): Promise<string> {
    const result = await runner(await this.locate())(cwd, ['rev-parse', '--show-toplevel'], [128]);
    if (result.code) {
      if (result.stderr.includes('not a git repository')) throw new GitFault('NOT_REPOSITORY', 'El directorio no pertenece a un repositorio Git.');
      throw new GitFault('UNSUPPORTED', 'Git no tiene un árbol de trabajo compatible.');
    }
    const root = cleanOutput(result.stdout);
    if (!isAbsolute(root) || /[\r\n\0]/.test(root)) throw failure();
    return realpath(root).catch(() => { throw failure(); });
  }

  async switchBranch(cwd: string, request: GitSwitchRequest, confirm: () => Promise<boolean>, current: () => boolean, onConfirmed?: () => void): Promise<GitSnapshot> {
    const git = runner(await this.locate());
    const snapshot = await this.inspectWith(git, cwd);
    return this.exclusive(snapshot.commonDir, async () => {
      const verify = (state: GitSnapshot) => {
        const target = state.branches.find(branch => !branch.remote && branch.name === request.branch);
        if (state.commonDir !== snapshot.commonDir || state.root !== request.expectedRoot || state.oid !== request.expectedHead || state.branch !== request.expectedBranch ||
          (request.newBranch ? !!target || request.expectedTarget !== null : target?.oid !== request.expectedTarget)) throw stale();
        if (state.staged || state.unstaged || state.untracked || state.conflicts) throw new GitFault('DIRTY', 'Hay cambios locales. Resuélvelos antes de cambiar de rama.');
        if (target?.worktree && comparePath(target.worktree) !== comparePath(state.root)) throw new GitFault('BRANCH_OCCUPIED', 'La rama está ocupada por otro worktree.');
      };
      verify(snapshot);
      if (snapshot.branch === request.branch) return snapshot;
      if (!current() || !await confirm() || !current()) throw new GitFault('NOT_AUTHORIZED', 'Cambio de rama cancelado.');
      onConfirmed?.();
      const latest = await this.inspectWith(git, cwd);
      verify(latest);
      if (request.newBranch && (request.branch.startsWith('-') || (await git(latest.root, ['check-ref-format', `refs/heads/${request.branch}`], [1])).code)) throw new GitFault('INVALID_ARGUMENT', 'El nombre de rama no es válido.');
      await checkFilters(git, latest.root, request.newBranch ? undefined : request.expectedTarget ?? undefined);
      // Do not rely on porcelain's deliberate omission of dirty submodule state.
      const [tracked, targetTree] = await Promise.all([
        git(latest.root, ['ls-files', '--stage', '-z']), git(latest.root, ['ls-tree', '-r', '-z', request.newBranch ? 'HEAD' : request.expectedTarget!], request.newBranch && !latest.oid ? [128] : []),
      ]);
      if (latest.submodule || [tracked.stdout, targetTree.stdout].some(output => /(?:^|\0)160000 /.test(output))) {
        throw new GitFault('UNSUPPORTED', 'El cambio de rama en repositorios con submódulos no está habilitado.');
      }
      if (!current()) throw new GitFault('NOT_AUTHORIZED', 'Cambio de rama cancelado.');
      await git(latest.root, request.newBranch ? ['switch', '-c', request.branch] : ['switch', '--no-guess', '--', request.branch]);
      return this.inspectWith(git, cwd);
    });
  }

  async worktreeDirectory(cwd: string, directory: string): Promise<string> {
    const git = runner(await this.locate());
    const snapshot = await this.inspectWith(git, cwd);
    const target = snapshot.worktrees.find(tree => !tree.prunable && !tree.bare && comparePath(tree.directory) === comparePath(directory));
    if (!target) throw stale();
    const actual = await inspectLocalDirectory(target.directory, true).catch(() => { throw stale(); });
    const gitDir = cleanOutput((await git(actual.directory, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).stdout);
    const actualRoot = cleanOutput((await git(actual.directory, ['rev-parse', '--show-toplevel'])).stdout);
    if (comparePath(await realpath(gitDir)) !== comparePath(snapshot.commonDir) || comparePath(actualRoot) !== comparePath(actual.directory)) throw stale();
    return actual.directory;
  }

  async createWorktree(cwd: string, parent: string, request: GitWorktreeRequest,
    confirm: (destination: string) => Promise<boolean>, current: () => boolean): Promise<GitSnapshot> {
    if (!validWorktreeFolder(request.folder) || request.branch.startsWith('-') || !isOid(request.expectedSource)) throw invalidWorktree();
    const git = runner(await this.locate());
    const snapshot = await this.inspectWith(git, cwd);
    return this.exclusive(snapshot.commonDir, async () => {
      const selected = await inspectLocalDirectory(parent, true).catch(() => { throw invalidWorktree(); });
      const destination = join(selected.directory, request.folder);
      if (destination.length > 4096) throw invalidWorktree();
      const verify = async (state: GitSnapshot) => {
        if (state.root !== request.expectedRoot || state.commonDir !== snapshot.commonDir) throw stale();
        if (state.submodule || contains(state.commonDir, destination) || state.worktrees.some(tree => contains(tree.directory, destination))) throw invalidWorktree();
        const local = state.branches.filter(ref => !ref.remote);
        const branch = local.find(ref => ref.name === request.branch);
        const source = request.newBranch && request.source === 'HEAD' ? state.oid : local.find(ref => ref.name === request.source)?.oid;
        if (!source || source !== request.expectedSource || (!request.newBranch && branch?.oid !== source)) throw stale();
        if (request.newBranch && branch) throw invalidWorktree();
        if (!request.newBranch && branch?.worktree) throw new GitFault('BRANCH_OCCUPIED', 'La rama está ocupada por otro worktree.');
        if ((await git(state.root, ['check-ref-format', `refs/heads/${request.branch}`], [1])).code) throw invalidWorktree();
        const actual = await inspectLocalDirectory(parent, true).catch(() => { throw invalidWorktree(); });
        if (actual.directory !== selected.directory || actual.device !== selected.device || actual.inode !== selected.inode) throw stale();
        const enclosing = await git(actual.directory, ['rev-parse', '--show-toplevel'], [128]);
        if (enclosing.code === 0) throw invalidWorktree();
        if (!enclosing.stderr.includes('not a git repository')) throw failure();
        try { await lstat(destination); throw invalidWorktree(); }
        catch (error) { if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error; }
      };
      await verify(snapshot);
      if (!current() || !await confirm(destination) || !current()) throw new GitFault('NOT_AUTHORIZED', 'Creación del worktree cancelada.');
      const latest = await this.inspectWith(git, cwd);
      await verify(latest);
      await checkFilters(git, latest.root, request.expectedSource);
      const tree = await git(latest.root, ['ls-tree', '-r', '-z', request.expectedSource]);
      if (/(?:^|\0)160000 /.test(tree.stdout)) throw new GitFault('UNSUPPORTED', 'La rama contiene submódulos; no se puede crear el worktree desde Órbita.');
      if (!current()) throw new GitFault('NOT_AUTHORIZED', 'Creación del worktree cancelada.');
      try {
        await git(latest.root, ['worktree', 'add', ...(request.newBranch ? ['-b', request.branch] : []), '--', destination, request.newBranch ? request.expectedSource : request.branch]);
      } catch { throw new GitFault('GIT_FAILURE', 'Git no completó el worktree. Actualiza la lista y revisa el destino; Órbita no elimina archivos de una operación parcial.'); }
      return this.inspectWith(git, cwd);
    });
  }
}
