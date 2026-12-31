import { Injectable, signal } from '@angular/core';
import type { GitBranch, GitSnapshot } from '../../../../shared/git-api';

export class TerminalGitContext {
  readonly snapshot = signal<GitSnapshot | null>(null);
  readonly busy = signal(false);
  readonly switching = signal(false);
  readonly message = signal('');
  readonly cwd = signal('');
  private sequence = 0;
  private refreshRequested = false;

  constructor(readonly id: string, readonly workspaceId: string, readonly frameId: string | undefined, cwd: string) { this.cwd.set(cwd); }

  async inspect(force = false): Promise<void> {
    const api = window.desktop?.terminal.git;
    if (!api) return;
    if (this.busy()) { this.refreshRequested = true; return; }
    const sequence = ++this.sequence;
    this.busy.set(true);
    try {
      const result = await api.inspect(this.id, force);
      if (sequence !== this.sequence) return;
      this.snapshot.set(result.ok ? result.value : null);
      this.message.set(!result.ok && result.error.code !== 'NOT_REPOSITORY' ? result.error.message : '');
    } catch {
      if (sequence === this.sequence) { this.snapshot.set(null); this.message.set('No se pudo consultar Git.'); }
    } finally {
      if (sequence === this.sequence) {
        this.busy.set(false);
        if (this.refreshRequested) { this.refreshRequested = false; void this.inspect(true); }
      }
    }
  }

  async switchBranch(branch: GitBranch | string, newBranch = false): Promise<void> {
    const api = window.desktop?.terminal.git;
    const repo = this.snapshot();
    if (!api || !repo || this.busy()) return;
    this.busy.set(true); this.message.set('');
    try {
      const result = await api.switchBranch(this.id, { branch: typeof branch === 'string' ? branch : branch.name, newBranch,
        expectedRoot: repo.root, expectedBranch: repo.branch, expectedHead: repo.oid,
        expectedTarget: typeof branch === 'string' ? null : branch.oid });
      if (result.ok) this.snapshot.set(result.value);
      else { this.message.set(result.error.message); await this.refreshAfterFailure(api); }
    } catch { this.message.set('No se pudo cambiar de rama.'); await this.refreshAfterFailure(api); }
    finally {
      this.switching.set(false);
      this.busy.set(false);
      if (this.refreshRequested) { this.refreshRequested = false; void this.inspect(true); }
    }
  }

  private async refreshAfterFailure(api: NonNullable<typeof window.desktop>['terminal']['git']): Promise<void> {
    try { const result = await api.inspect(this.id, true); this.snapshot.set(result.ok ? result.value : null); }
    catch { this.snapshot.set(null); }
  }

  dispose(): void { this.sequence++; this.switching.set(false); }
}

@Injectable({ providedIn: 'root' })
export class TerminalGitContexts {
  readonly entries = signal<readonly TerminalGitContext[]>([]);
  private readonly lastDirectories = signal<ReadonlyMap<string, string>>(new Map());
  private readonly contexts = new Map<string, TerminalGitContext>();
  private readonly unsubscribe: (() => void)[] = [];
  private frameKey(space: string, frame: string): string { return JSON.stringify([space, frame]); }
  private remember(context: TerminalGitContext, cwd: string): void {
    if (context.frameId) this.lastDirectories.update(current => new Map(current).set(this.frameKey(context.workspaceId, context.frameId!), cwd));
  }
  lastDirectory(space: string, frame: string): string | undefined { return this.lastDirectories().get(this.frameKey(space, frame)); }
  forgetFrame(space: string, frame: string): void {
    this.lastDirectories.update(current => {
      const next = new Map(current);
      next.delete(this.frameKey(space, frame));
      return next;
    });
  }

  register(id: string, workspaceId: string, frameId: string | undefined, cwd: string): TerminalGitContext {
    if (!this.contexts.size) {
      const api = window.desktop?.terminal;
      if (api) {
        this.unsubscribe.push(api.onCwd(event => {
          const context = this.contexts.get(event.id);
          if (!context) return;
          context.cwd.set(event.cwd);
          this.remember(context, event.cwd);
          context.snapshot.set(null);
          void context.inspect();
        }));
        this.unsubscribe.push(api.git.onChanged(id => { const context = this.contexts.get(id); if (context) void context.inspect(); }));
        this.unsubscribe.push(api.git.onSwitchStarted(id => {
          const context = this.contexts.get(id);
          if (context?.busy()) context.switching.set(true);
        }));
        const focus = () => { for (const context of this.contexts.values()) void context.inspect(true); };
        window.addEventListener('focus', focus);
        this.unsubscribe.push(() => window.removeEventListener('focus', focus));
      }
    }
    const context = new TerminalGitContext(id, workspaceId, frameId, cwd);
    this.contexts.set(id, context);
    this.remember(context, cwd);
    this.entries.set([...this.contexts.values()]);
    return context;
  }

  initialize(id: string, cwd?: string): void {
    const context = this.contexts.get(id);
    if (!context) return;
    if (cwd !== undefined) { context.cwd.set(cwd); this.remember(context, cwd); }
    void context.inspect(true);
  }

  remove(id: string): void {
    this.contexts.get(id)?.dispose();
    this.contexts.delete(id);
    this.entries.set([...this.contexts.values()]);
    if (!this.contexts.size) for (const remove of this.unsubscribe.splice(0)) remove();
  }
}
