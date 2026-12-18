import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import type { GitBranch, GitSnapshot } from '../../../../shared/git-api';
import { ProjectGitStates } from './project-git-state';

@Component({
  selector: 'orbita-project-git', standalone: true,
  host: { '(window:focus)': 'refreshOnFocus()', '(window:resize)': 'positionSelector()' },
  template: `
    @if (selector()) {
      <button #trigger type="button" class="shell-context-trigger branch-selector" aria-label="Seleccionar rama Git" aria-haspopup="dialog"
        [attr.aria-expanded]="selectorOpen()" [title]="message() || snapshot()?.root || projectName()" (click)="toggleSelector()">
        <span class="material-symbols-outlined" aria-hidden="true">account_tree</span><span class="branch-project-name">{{ projectName() }}</span>
        <span class="branch-current">{{ snapshot()?.branch ?? (snapshot() ? 'HEAD separado' : busy() ? 'Consultando…' : 'Git local') }}</span>
        <span class="material-symbols-outlined selector-chevron" aria-hidden="true">{{ selectorOpen() ? 'expand_less' : 'expand_more' }}</span>
      </button>
    }
    <section #surface [class.project-git]="!selector()" [class.project-branch-popover]="selector()" [attr.popover]="selector() ? 'auto' : null"
      [attr.role]="selector() ? 'dialog' : null" aria-label="Repositorio Git" [attr.aria-busy]="busy()" (toggle)="selectorToggled()">
      <div class="project-section-heading">
        @if (selector()) { <strong>{{ projectName() }}</strong> }
        @else { <button type="button" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">Git local</button> }
        @if (expanded() || selector()) { <button type="button" [disabled]="busy()" (click)="refresh()">Actualizar</button> }
      </div>
      @if (expanded() || selector()) {
        @if (message()) { <p role="status">{{ message() }}</p> }
        @if (busy() && !snapshot()) { <p role="status">Consultando Git…</p> }
        @if (snapshot(); as repo) {
          <p [class.project-git-head]="!selector()" class="git-current-heading" [title]="repo.root">{{ repo.branch ?? 'HEAD separado' }}{{ repo.oid ? '' : ' · sin commits' }} @if (repo.submodule) { · submódulo }</p>
          <p>{{ repo.staged }} preparados · {{ repo.unstaged }} modificados · {{ repo.untracked }} sin seguimiento @if (repo.conflicts) { · {{ repo.conflicts }} conflictos }</p>
          @if (repo.upstream) { <p>{{ repo.upstream }} @if (repo.ahead !== null && repo.behind !== null) { · ↑{{ repo.ahead }} ↓{{ repo.behind }} }</p> }
          <details>
            <summary>Ramas locales y referencias conocidas ({{ repo.branches.length }})</summary>
            <ul>
              @for (branch of repo.branches; track branch.remote + ':' + branch.name) {
                <li><span [title]="branch.worktree ?? branch.name">{{ branch.name }} @if (branch.remote) { · remota } @else if (branch.name === repo.branch) { · actual } @else if (branch.worktree) { · ocupada }</span>
                @if (!branch.remote && branch.name !== repo.branch) {
                  <button type="button" [disabled]="busy() || !!branch.worktree || repo.submodule || !!(repo.staged + repo.unstaged + repo.untracked + repo.conflicts)" (click)="switchBranch(repo, branch)">Cambiar</button>
                }</li>
              } @empty { <li>No hay ramas todavía.</li> }
            </ul>
          </details>
          <details>
            <summary>Worktrees ({{ repo.worktrees.length }})</summary>
            <ul>
              @for (tree of repo.worktrees; track tree.directory) {
                <li><span [title]="tree.directory">{{ tree.branch ?? 'HEAD separado' }} @if (tree.primary) { · principal } @if (tree.locked) { · bloqueado } @if (tree.prunable) { · ausente }<br>{{ tree.directory }}</span>
                <button type="button" [disabled]="tree.prunable || tree.bare || busy()" (click)="terminalRequested.emit(tree.directory)">Terminal</button></li>
              }
            </ul>
            @if (repo.oid && !repo.submodule) {
              <form class="worktree-create" (submit)="createWorktree($event, repo, folder.value, existing.value, newBranch.value, source.value)">
                <label>Carpeta nueva <input #folder required maxlength="120" placeholder="Nombre del directorio"></label>
                <label>Rama existente <select #existing><option value="">Crear rama nueva</option>
                  @for (branch of repo.branches; track branch.remote + ':' + branch.name) {
                    @if (!branch.remote && !branch.worktree && branch.name !== repo.branch) { <option [value]="branch.name">{{ branch.name }}</option> }
                  }
                </select></label>
                <label>Nueva rama (si no se elige una existente) <input #newBranch maxlength="512"></label>
                <label>Origen de la nueva rama <select #source><option value="">HEAD actual</option>
                  @for (branch of repo.branches; track branch.remote + ':' + branch.name) {
                    @if (!branch.remote) { <option [value]="branch.name">{{ branch.name }}</option> }
                  }
                </select></label>
                <button type="submit" [disabled]="busy()">Elegir carpeta padre…</button>
              </form>
            }
          </details>
        }
      }
    </section>`,
})
export class ProjectGit {
  readonly projectId = input.required<string>();
  readonly projectName = input('Proyecto');
  readonly selector = input(false);
  readonly terminalRequested = output<string>();
  protected readonly expanded = signal(false);
  protected readonly selectorOpen = signal(false);
  private readonly states = inject(ProjectGitStates);
  private readonly state = computed(() => this.states.forProject(this.projectId()));
  protected readonly snapshot = computed(() => this.state().snapshot());
  readonly worktreeCount = computed(() => this.snapshot()?.worktrees.length);
  protected readonly busy = computed(() => this.state().busy());
  protected readonly message = computed(() => this.state().message());
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.positionSelector());
      const trigger = this.trigger()?.nativeElement;
      if (trigger) observer.observe(trigger);
      observer.observe(this.surface().nativeElement);
      destroy.onDestroy(() => observer.disconnect());
    });
    effect(() => {
      const id = this.projectId();
      const active = this.expanded() || this.selector();
      if (active) untracked(() => { void this.states.forProject(id).inspect(); });
    });
  }

  protected refresh(): void { void this.state().inspect(); }

  protected refreshOnFocus(): void { if ((this.expanded() || this.selector()) && !this.busy()) this.refresh(); }

  protected toggleSelector(): void {
    const panel = this.surface().nativeElement;
    if (panel.matches(':popover-open')) panel.hidePopover();
    else { panel.showPopover(); this.positionSelector(); this.refresh(); }
  }

  protected selectorToggled(): void { if (this.selector()) this.selectorOpen.set(this.surface().nativeElement.matches(':popover-open')); }

  protected positionSelector(): void {
    const trigger = this.trigger()?.nativeElement;
    const panel = this.surface().nativeElement;
    if (!trigger || !panel.matches(':popover-open')) return;
    const rect = trigger.getBoundingClientRect();
    const top = Math.max(8, rect.bottom + 10);
    panel.style.maxHeight = `${Math.max(0, innerHeight - top - 8)}px`;
    panel.style.top = `${top}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.getBoundingClientRect().width - 8))}px`;
  }

  protected switchBranch(repo: GitSnapshot, branch: GitBranch): void { void this.state().switchBranch(repo, branch); }

  protected createWorktree(event: Event, repo: GitSnapshot, folder: string, existing: string, newBranch: string, source: string): void {
    event.preventDefault();
    void this.state().createWorktree(repo, folder, existing, newBranch, source);
  }
}
