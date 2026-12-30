import { Component, input } from '@angular/core';
import { PopoverDirective } from 'orbita-ui';
import type { GitBranch, GitSnapshot } from '../../../../shared/git-api';
import { TerminalGitContext } from './terminal-git.service';

@Component({
  selector: 'orbita-terminal-git-selector', standalone: true, imports: [PopoverDirective],
  template: `
    @if (context().snapshot(); as repo) {
      <button type="button" class="terminal-git-trigger" aria-label="Seleccionar rama de esta terminal" aria-haspopup="dialog"
        [title]="repo.root" [ouiPopover]="branches" [popoverConfig]="{position: 'bottom-end', gap: 6, maxHeight: 320}"
        (opened)="refresh()">
        <span class="material-symbols-outlined" aria-hidden="true">account_tree</span>
        <span class="terminal-git-current">{{ repo.branch ?? 'HEAD separado' }}</span>
        <span class="material-symbols-outlined terminal-git-chevron" aria-hidden="true">expand_more</span>
      </button>
      <ng-template #branches>
        <section class="terminal-git-panel" role="dialog" aria-label="Ramas de esta terminal" [attr.aria-busy]="context().busy()">
          <div class="terminal-git-heading">
            <strong>Ramas locales</strong>
            <button type="button" class="terminal-git-refresh" aria-label="Actualizar ramas" title="Actualizar ramas"
              [disabled]="context().busy()" (click)="refresh()"><span class="material-symbols-outlined" aria-hidden="true">refresh</span></button>
          </div>
          @if (context().message()) { <p class="terminal-git-error" role="status">{{ context().message() }}</p> }
          <div class="terminal-git-list" role="group" aria-label="Ramas disponibles">
            @for (branch of localBranches(repo); track branch.name) {
                <button type="button" class="terminal-git-branch" [class.is-active]="branch.name === repo.branch"
                  [attr.aria-current]="branch.name === repo.branch ? 'true' : null"
                  [title]="blockedReason(repo, branch)" [disabled]="context().busy() || branch.name === repo.branch || !!branch.worktree || repo.submodule || dirty(repo)"
                  (click)="switchBranch(branch)">
                  <span class="terminal-git-check material-symbols-outlined" aria-hidden="true">{{ branch.name === repo.branch ? 'check' : '' }}</span>
                  <span class="terminal-git-name">{{ branch.name }}</span>
                </button>
            } @empty { <p class="terminal-git-empty">No hay ramas locales.</p> }
          </div>
        </section>
      </ng-template>
    }
  `,
  styles: [`
    :host { display: inline-flex; min-width: 0; -webkit-app-region: no-drag; }
    .terminal-git-trigger { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 132px; min-height: 24px; padding: 2px 6px; border: 1px solid var(--orbita-outline-variant); border-radius: 7px; background: var(--orbita-surface-container-low); color: var(--orbita-on-surface-variant); font: 400 10px/16px var(--font-mono); cursor: pointer; }
    .terminal-git-trigger:hover { background: var(--orbita-surface-container-highest); }
    .terminal-git-trigger:focus-visible, .terminal-git-refresh:focus-visible, .terminal-git-branch:focus-visible { outline: 1px solid var(--orbita-accent); outline-offset: 2px; }
    .terminal-git-trigger .material-symbols-outlined { flex: none; font-size: 12px; }
    .terminal-git-current { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--orbita-accent); }
    .terminal-git-trigger .terminal-git-chevron { font-size: 11px; }
    .terminal-git-panel { display: flex; flex-direction: column; gap: 6px; width: min(248px, calc(100vw - 16px)); max-height: min(320px, calc(100vh - 16px)); padding: 8px; border: 1px solid var(--orbita-outline-variant); border-radius: 12px; background: var(--orbita-surface-container); color: var(--orbita-on-surface); box-shadow: 0 16px 40px var(--orbita-panel-shadow); font: 400 11px/16px Geist, sans-serif; -webkit-app-region: no-drag; }
    .terminal-git-heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-inline: 5px; }
    .terminal-git-heading strong { font-weight: 500; }
    .terminal-git-refresh { display: grid; place-items: center; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--orbita-on-surface-variant); cursor: pointer; }
    .terminal-git-refresh:hover:not(:disabled), .terminal-git-branch:hover:not(:disabled) { background: var(--orbita-surface-container-highest); }
    .terminal-git-refresh:disabled, .terminal-git-branch:disabled:not(.is-active) { opacity: .5; cursor: default; }
    .terminal-git-refresh .material-symbols-outlined { font-size: 16px; }
    .terminal-git-list { display: grid; align-content: start; gap: 2px; flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
    .terminal-git-branch { display: flex; align-items: center; gap: 5px; width: 100%; min-height: 28px; padding: 4px 6px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .terminal-git-branch.is-active { background: color-mix(in srgb, var(--orbita-accent) 12%, transparent); color: var(--orbita-accent); }
    .terminal-git-check { flex: none; width: 14px; font-size: 14px; }
    .terminal-git-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .terminal-git-error, .terminal-git-empty { margin: 0; padding: 4px 6px; overflow-wrap: anywhere; }
    .terminal-git-error { color: var(--orbita-accent); }
  `],
})
export class TerminalGitSelector {
  readonly context = input.required<TerminalGitContext>();

  protected refresh(): void { void this.context().inspect(true); }
  protected switchBranch(branch: GitBranch): void { void this.context().switchBranch(branch); }
  protected localBranches(repo: GitSnapshot): readonly GitBranch[] { return repo.branches.filter(branch => !branch.remote); }
  protected dirty(repo: GitSnapshot): boolean { return !!(repo.staged + repo.unstaged + repo.untracked + repo.conflicts); }
  protected blockedReason(repo: GitSnapshot, branch: GitBranch): string {
    if (branch.name === repo.branch) return 'Rama activa';
    if (branch.worktree) return 'La rama está ocupada por otro worktree';
    if (repo.submodule) return 'No se puede cambiar de rama en un submódulo';
    if (this.dirty(repo)) return 'Hay cambios locales pendientes';
    return `Cambiar a ${branch.name}`;
  }
}
