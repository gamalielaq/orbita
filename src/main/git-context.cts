import { watch, type FSWatcher } from 'node:fs';
import { resolve } from 'node:path';
import type { GitSnapshot } from '../shared/git-api.js';
import { GitRepository } from '../core/git/git-repository.cjs';

const key = (value: string) => process.platform === 'win32' ? resolve(value).toLowerCase() : resolve(value);

/** Git observations are shared by cwd; watches exist only while a terminal uses the worktree. */
export class GitContextHub {
  readonly repository = new GitRepository();
  private readonly cache = new Map<string, GitSnapshot>();
  private readonly pending = new Map<string, Promise<GitSnapshot>>();
  private readonly pathRoots = new Map<string, string>();
  private readonly sessions = new Map<string, { cwd: string; root: string }>();
  private readonly watches = new Map<string, { watchers: FSWatcher[]; users: Set<string>; timer?: NodeJS.Timeout }>();

  constructor(private readonly changed: (id: string) => void) {}

  async inspect(id: string, cwd: string, force = false): Promise<GitSnapshot> {
    const path = key(cwd);
    const root = !force && this.pathRoots.get(path) || key(await this.repository.resolveRoot(cwd));
    this.pathRoots.set(path, root);
    if (force) this.cache.delete(root);
    let snapshot: GitSnapshot;
    try { snapshot = this.cache.get(root) ?? await this.load(root, cwd); }
    catch (error) { if (![...this.sessions.values()].some(value => key(value.cwd) === path)) this.pathRoots.delete(path); throw error; }
    const previous = this.sessions.get(id);
    if (previous?.root === root) {
      this.sessions.set(id, { cwd, root });
      if (key(previous.cwd) !== path && ![...this.sessions.values()].some(value => key(value.cwd) === key(previous.cwd))) this.pathRoots.delete(key(previous.cwd));
      return snapshot;
    }
    this.release(id);
    this.pathRoots.set(path, root);
    let group = this.watches.get(root);
    if (!group) {
      const watchers: FSWatcher[] = [];
      const notify = () => {
        const current = this.watches.get(root);
        if (!current || current.timer) return;
        current.timer = setTimeout(() => {
          current.timer = undefined;
          this.cache.delete(root);
          for (const user of current.users) this.changed(user);
        }, 100);
      };
      for (const directory of new Set([snapshot.gitDir, snapshot.commonDir])) {
        try { const observer = watch(directory, { persistent: false, recursive: true }, notify); observer.on('error', notify); watchers.push(observer); }
        catch { /* Focus refresh remains available if filesystem watching is unsupported. */ }
      }
      group = { watchers, users: new Set() };
      this.watches.set(root, group);
    }
    group.users.add(id);
    this.sessions.set(id, { cwd, root });
    return snapshot;
  }

  private load(root: string, cwd: string): Promise<GitSnapshot> {
    let request = this.pending.get(root);
    if (!request) {
      request = this.repository.inspect(cwd).then(snapshot => { this.cache.set(root, snapshot); return snapshot; });
      this.pending.set(root, request);
      void request.finally(() => this.pending.delete(root)).catch(() => {});
    }
    return request;
  }

  release(id: string): void {
    const old = this.sessions.get(id);
    if (!old) return;
    this.sessions.delete(id);
    if (![...this.sessions.values()].some(value => key(value.cwd) === key(old.cwd))) this.pathRoots.delete(key(old.cwd));
    const group = this.watches.get(old.root);
    if (!group) return;
    group.users.delete(id);
    if (group.users.size) return;
    if (group.timer) clearTimeout(group.timer);
    for (const observer of group.watchers) observer.close();
    this.watches.delete(old.root);
    this.cache.delete(old.root);
    for (const [path, root] of this.pathRoots) if (root === old.root) this.pathRoots.delete(path);
  }

  count(root: string): number { return [...this.sessions.values()].filter(value => value.root === key(root)).length; }
  invalidate(root: string): void {
    const target = key(root);
    this.cache.delete(target);
    for (const id of this.watches.get(target)?.users ?? []) this.changed(id);
  }
  close(): void { for (const id of [...this.sessions.keys()]) this.release(id); }
}
