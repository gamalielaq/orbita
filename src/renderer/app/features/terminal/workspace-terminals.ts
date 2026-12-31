import { ApplicationRef, Component, ComponentRef, ElementRef, EnvironmentInjector, Injectable, createComponent, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { SavedTerminal } from '../../../../shared/workspace-api';
import { TERMINAL_VIEW_LIMIT } from '../../../../shared/workspace-api';
import type { TerminalState } from '../../../../shared/terminal-api';
import { TerminalView } from './terminal-view';
import { TerminalGitContexts } from './terminal-git.service';

type Session = { view: ComponentRef<TerminalView>; owner?: HTMLElement };

// Application-owned views retain the parser, both bounded xterm buffers and their
// single output subscription. Frames borrow the host, never the PTY lifetime.
@Injectable({ providedIn: 'root' })
export class WorkspaceTerminals {
  private readonly spaces = new Map<string, Map<string, Session>>();
  private readonly pending = new Map<string, Set<string>>();
  private readonly revision = signal(0);
  private readonly app = inject(ApplicationRef);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly gitContexts = inject(TerminalGitContexts);

  capacityUsage(): number {
    this.revision();
    let count = 0;
    for (const ids of this.pending.values()) count += ids.size;
    for (const sessions of this.spaces.values()) for (const { view } of sessions.values()) {
      const state = view.instance.currentSession();
      if (state ? state.status === 'running' : view.instance.headerState().status !== 'Error') count++;
    }
    return count;
  }

  // Reserve synchronously, before a new leaf renders/acquires its retained view.
  reserve(space: string, frame: string): boolean {
    if (this.spaces.get(space)?.has(frame) || this.pending.get(space)?.has(frame) || this.capacityUsage() >= TERMINAL_VIEW_LIMIT) return false;
    const ids = this.pending.get(space) ?? new Set<string>();
    ids.add(frame);
    this.pending.set(space, ids);
    this.revision.update(value => value + 1);
    return true;
  }

  private unreserve(space: string, frame: string): void {
    const ids = this.pending.get(space);
    if (!ids?.delete(frame)) return;
    if (!ids.size) this.pending.delete(space);
    this.revision.update(value => value + 1);
  }

  acquire(space: string, frame: string, owner: HTMLElement): ComponentRef<TerminalView> {
    const sessions = this.spaces.get(space) ?? new Map<string, Session>();
    this.spaces.set(space, sessions);
    let session = sessions.get(frame);
    if (!session) {
      const view = createComponent(TerminalView, { environmentInjector: this.environmentInjector });
      view.setInput('windowId', frame);
      view.setInput('workspaceId', space || undefined);
      this.app.attachView(view.hostView);
      session = { view };
      sessions.set(frame, session);
      this.unreserve(space, frame);
      this.revision.update(value => value + 1);
    }
    session.owner = owner;
    owner.appendChild(session.view.location.nativeElement);
    return session.view;
  }

  setVisible(space: string, frame: string, owner: HTMLElement, visible: boolean): void {
    const session = this.spaces.get(space)?.get(frame);
    if (session?.owner === owner) session.view.setInput('visible', visible);
  }

  detach(space: string, frame: string, owner: HTMLElement): void {
    const session = this.spaces.get(space)?.get(frame);
    if (session?.owner !== owner) return;
    session.owner = undefined;
    session.view.setInput('visible', false);
    session.view.setInput('canAutoFocus', undefined);
    session.view.location.nativeElement.remove();
  }

  close(space: string, frame: string): void {
    this.unreserve(space, frame);
    const sessions = this.spaces.get(space);
    const session = sessions?.get(frame);
    if (!sessions || !session) return;
    sessions.delete(frame);
    this.revision.update(value => value + 1);
    if (!sessions.size) this.spaces.delete(space);
    session.view.destroy();
    this.gitContexts.forgetFrame(space || 'principal', frame);
  }

  remove(space: string): void {
    for (const frame of this.spaces.get(space)?.keys() ?? []) this.close(space, frame);
    if (this.pending.delete(space)) this.revision.update(value => value + 1);
  }
}

@Component({ selector: 'orbita-terminal-slot', template: '', host: { style: 'display: contents' } })
export class TerminalSlot {
  readonly workspaceId = input<string>();
  readonly windowId = input.required<string>();
  readonly configuration = input.required<SavedTerminal>();
  readonly projectId = input<string>();
  readonly worktree = input<string>();
  readonly requireStart = input(false);
  readonly forceDirectory = input(false);
  readonly splitFrom = input<string>();
  readonly visible = input(true);
  readonly canAutoFocus = input.required<(id: string) => boolean>();
  readonly configurationChange = output<SavedTerminal>();
  private readonly view = signal<TerminalView | undefined>(undefined);
  private readonly sessions = inject(WorkspaceTerminals);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    effect(onCleanup => {
      const space = this.workspaceId() ?? '';
      const id = this.windowId();
      const config = this.configuration();
      const ref = untracked(() => this.sessions.acquire(space, id, this.host));
      ref.setInput('profile', config.profile);
      ref.setInput('cwd', config.cwd ?? undefined);
      ref.setInput('agent', config.agent);
      ref.setInput('projectId', this.projectId());
      ref.setInput('worktree', this.worktree());
      ref.setInput('requireStart', this.requireStart());
      ref.setInput('forceDirectory', this.forceDirectory());
      ref.setInput('splitFrom', this.splitFrom());
      ref.setInput('visible', untracked(this.visible));
      ref.setInput('canAutoFocus', this.canAutoFocus());
      this.view.set(ref.instance);
      const subscription = ref.instance.configurationChange.subscribe(next => {
        this.configurationChange.emit(next);
      });
      onCleanup(() => {
        subscription.unsubscribe();
        this.sessions.detach(space, id, this.host);
      });
    });
    effect(() => {
      const visible = this.visible();
      const view = this.view();
      if (view) this.sessions.setVisible(this.workspaceId() ?? '', this.windowId(), this.host, visible);
    });
  }

  // A parent view query can expose this slot before Angular assigns required
  // inputs. The retained view's optional ID is set by acquire before publication.
  paneId(): string | undefined { return this.view()?.windowId(); }
  focus(): boolean { return this.view()?.focus() ?? false; }
  sessionState(): TerminalState | null { return this.view()?.currentSession() ?? null; }
  headerState() { return this.view()?.headerState() ?? { icon: 'terminal', status: 'Iniciando', running: false }; }
  agentState() { return this.view()?.agentState() ?? null; }
}
