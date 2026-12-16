import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import type { DirectoryEntry, DirectoryListing } from '../../../../shared/directory-api';
import type { TerminalResult } from '../../../../shared/terminal-api';

@Component({
  selector: 'orbita-directory-picker', standalone: true,
  template: `
    <nav class="directory-crumbs" aria-label="Directorio actual">
      @for (segment of segments(); track segment.path) {
        <button type="button" [title]="segment.path" [attr.aria-expanded]="open() && root() === segment.path" (click)="show(segment.path)">{{ segment.name }}</button>
        @if (!$last) { <span aria-hidden="true">›</span> }
      }
    </nav>
    @if (open()) {
      <section class="directory-menu" [class.above]="above()" [style.max-height.px]="availableHeight()" aria-label="Explorar carpetas">
        <header><button type="button" (click)="browse(null)">Unidades</button>
          <button type="button" [disabled]="root() === null" (click)="browse(listing()?.parent ?? null)">↑ Superior</button></header>
        <p class="directory-location" [title]="root() ?? ''">Explorando: {{ root() ?? 'Unidades disponibles' }}</p>
        <input #search type="search" maxlength="120" placeholder="Filtrar carpetas" aria-label="Filtrar carpetas" [value]="query()" (input)="filter($event)" (keydown.arrowdown)="focusFirst($event)">
        <div class="directory-entries" (keydown.arrowdown)="step($event, 1)" (keydown.arrowup)="step($event, -1)">
          @for (entry of listing()?.entries ?? []; track entry.path) {
            <button type="button" [title]="entry.path" (click)="browse(entry.path)">{{ entry.name }} ›</button>
          } @empty { @if (!waiting() && !message()) { <span>Sin carpetas</span> } }
        </div>
        @if (listing()?.truncated) { <small>Hay más carpetas. Acota el filtro.</small> }
        @if (waiting()) { <small role="status">Cargando carpetas…</small> }
        @if (message(); as error) { <small role="status">{{ error }}</small> }
        <footer><button type="button" (click)="dismiss()">Cancelar</button>
          <button type="button" [disabled]="!listing()?.path || waiting() || changing()" (click)="confirm()">Ir a esta carpeta</button></footer>
      </section>
    }
  `,
  host: { '[style.top.px]': 'offset()', '[style.--directory-row-height.px]': 'rowHeight()', '(keydown.escape)': 'escape($event)' },
})
export class DirectoryPicker {
  readonly cwd = input.required<string>();
  readonly offset = input.required<number>();
  readonly rowHeight = input.required<number>();
  readonly surfaceHeight = input.required<number>();
  readonly list = input.required<(path: string | null, search: string) => Promise<TerminalResult<DirectoryListing>>>();
  readonly change = input.required<(path: string) => Promise<TerminalResult<void>>>();
  readonly closed = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');
  protected readonly open = signal(false);
  protected readonly root = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly listing = signal<DirectoryListing | null>(null);
  protected readonly waiting = signal(false);
  protected readonly changing = signal(false);
  protected readonly message = signal('');
  private revision = 0;
  private readonly below = computed(() => this.surfaceHeight() - this.offset() - this.rowHeight());
  protected readonly above = computed(() => this.below() < 230 && this.offset() > this.below());
  protected readonly availableHeight = computed(() => Math.max(0, Math.min(300, (this.above() ? this.offset() : this.below()) - 4)));
  protected readonly segments = computed<DirectoryEntry[]>(() => {
    const [drive, ...pieces] = this.cwd().split('\\');
    let path = `${drive}\\`;
    return [{ path, name: drive }, ...pieces.filter(Boolean).map(name => {
      path += `${path.endsWith('\\') ? '' : '\\'}${name}`;
      return { path, name };
    })];
  });

  constructor() {
    effect(onCleanup => {
      if (!this.open()) return;
      const document = this.host.ownerDocument;
      const outside = (event: PointerEvent) => {
        if (event.target instanceof Node && !this.host.contains(event.target)) this.dismiss(false);
      };
      document.addEventListener('pointerdown', outside, true);
      onCleanup(() => document.removeEventListener('pointerdown', outside, true));
    });
    effect(onCleanup => {
      if (!this.open()) return;
      const root = this.root();
      const query = this.query();
      const revision = ++this.revision;
      this.waiting.set(true);
      this.message.set('');
      const timer = setTimeout(() => {
        void this.list()(root, query).then(result => {
          if (this.revision !== revision) return;
          if (result.ok) this.listing.set(result.value);
          else { this.listing.set(null); this.message.set(result.error.message); }
        }, () => { if (this.revision === revision) { this.listing.set(null); this.message.set('No se pudo consultar la carpeta.'); } })
          .finally(() => { if (this.revision === revision) this.waiting.set(false); });
      }, query ? 170 : 0);
      onCleanup(() => { clearTimeout(timer); this.revision++; });
    });
  }

  protected show(path: string): void {
    if (this.changing()) return;
    if (this.open() && this.root() === path) { this.dismiss(); return; }
    this.browse(path);
    this.open.set(true);
    afterNextRender(() => this.search()?.nativeElement.focus(), { injector: this.injector });
  }
  protected browse(path: string | null): void { if (!this.changing()) { this.root.set(path); this.query.set(''); this.listing.set(null); this.waiting.set(true); } }
  protected filter(event: Event): void { this.query.set((event.target as HTMLInputElement).value); }
  protected escape(event: Event): void { event.preventDefault(); event.stopPropagation(); this.dismiss(); }
  protected dismiss(focus = true): void {
    // Do not remove the focused input during an outside pointerdown: its focusout
    // would cancel a window drag that starts in the same event. Keep focus on a
    // surviving anchor until the clicked target applies its normal focus policy.
    if (!focus && this.host.contains(this.host.ownerDocument.activeElement)) {
      this.host.querySelector<HTMLButtonElement>('.directory-crumbs button')?.focus({ preventScroll: true });
    }
    this.open.set(false);
    if (focus) this.closed.emit();
  }

  protected focusFirst(event: Event): void {
    const first = this.host.querySelector<HTMLButtonElement>('.directory-entries button');
    if (first) { event.preventDefault(); first.focus(); }
  }
  protected step(event: Event, direction: number): void {
    const buttons = [...this.host.querySelectorAll<HTMLButtonElement>('.directory-entries button')];
    const index = buttons.findIndex(button => button === event.target);
    if (index < 0) return;
    event.preventDefault();
    if (index + direction < 0) this.search()?.nativeElement.focus();
    else buttons[index + direction]?.focus();
  }

  protected async confirm(): Promise<void> {
    const path = this.listing()?.path;
    if (!path || this.waiting() || this.changing()) return;
    this.changing.set(true);
    try {
      const result = await this.change()(path);
      if (result.ok) this.dismiss();
      else this.message.set(result.error.message);
    } catch { this.message.set('No se pudo confirmar el cambio de directorio.'); }
    finally { this.changing.set(false); }
  }
}
