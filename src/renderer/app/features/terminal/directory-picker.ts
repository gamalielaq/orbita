import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { DirectoryEntry, DirectoryListing } from '../../../../shared/directory-api';
import type { TerminalResult } from '../../../../shared/terminal-api';

@Component({
    selector: 'orbita-directory-picker', standalone: true, imports: [NgTemplateOutlet],
    template: `
    <nav class="directory-crumbs" aria-label="Directorio actual">
      <button type="button" class="directory-trigger" [class.is-open]="open()" [attr.aria-expanded]="open()" aria-label="Selector de directorio" (click)="show(cwd(), $event)">
        <span class="material-symbols-outlined" aria-hidden="true">{{ open() ? 'folder_open' : 'folder' }}</span>
      </button>
      @for (segment of segments(); track segment.path) {
        <button type="button" [class.current]="$last" [title]="segment.path" [attr.aria-expanded]="open() && root() === segment.path" (click)="show(segment.path, $event)">{{ segment.name }}
          @if ($last) {<span class="material-symbols-outlined" aria-hidden="true">{{ open() ? 'expand_less' : 'expand_more' }}</span>}
        </button>
        @if (!$last) { <span class="directory-separator" aria-hidden="true">/</span> }
      }
    </nav>
    @if (open()) {
      <section #menu popover="manual" class="directory-menu" [class.above]="above()" [style.max-height.px]="availableHeight()" aria-label="Explorar carpetas" (keydown)="shortcut($event)">
        <header>
          <div class="directory-menu-line">
            <span class="directory-location" [title]="cwd()">cwd: {{ cwd() }}</span>
            @if (query() && !selected()) { <span class="directory-count">{{ entries().length }} coincidencias</span> }
            @else { <button type="button" class="directory-parent" aria-label="Directorio superior" [disabled]="root() === null || waiting()" (click)="browse(listing()?.parent ?? null)"><span class="material-symbols-outlined" aria-hidden="true">arrow_upward</span>..</button> }
          </div>
          <div class="directory-exploring" [hidden]="!!query() && !selected()" aria-label="Explorando" [title]="root() ?? ''">
            @if (mode() === 'folders') {
              @for (part of explored(); track part.path) {
                <button type="button" [title]="part.path" [class.directory-count]="$last" (click)="browse(part.path)">{{ part.name }}</button>
                @if (!$last) { <span aria-hidden="true">/</span> }
              }
            } @else { <span>{{ mode() === 'drives' ? 'Unidades y recientes' : 'Directorios recientes' }}</span> }
          </div>
        </header>
        <div class="directory-search-tools" [hidden]="!!selected()">
          <div class="directory-search">
            <span class="material-symbols-outlined" aria-hidden="true">search</span>
            <input #search type="search" maxlength="120" placeholder="Filtrar carpetas…" aria-label="Filtrar carpetas" [value]="query()" (input)="filter($event)" (keydown.arrowdown)="focusFirst($event)">
            @if (query()) { <button type="button" aria-label="Limpiar búsqueda" (click)="clearSearch()"><span class="material-symbols-outlined" aria-hidden="true">close</span></button> }
            @else { <kbd>/</kbd> }
          </div>
          <div class="directory-shortcuts" [hidden]="!!query()" aria-label="Accesos rápidos">
            <button type="button" [disabled]="!home()" (click)="browse(home())"><span class="material-symbols-outlined" aria-hidden="true">home</span>Personal</button>
            <button type="button" aria-label="Recientes" [class.selected]="mode() === 'recent'" (click)="openShortcut('recent')"><span class="material-symbols-outlined" aria-hidden="true">history</span>Recientes</button>
            <button type="button" aria-label="Unidades" [class.selected]="mode() === 'drives'" (click)="openShortcut('drives')"><span class="material-symbols-outlined" aria-hidden="true">hard_drive</span>Unidades</button>
          </div>
        </div>
        <div class="directory-entries" (keydown.arrowdown)="step($event, 1)" (keydown.arrowup)="step($event, -1)">
          @if (mode() === 'drives') { <h3>Unidades locales</h3> }
          @for (entry of entries(); track entry.path) {
            <ng-container *ngTemplateOutlet="directoryRow; context: { $implicit: entry }" />
          } @empty { @if (!waiting() && !message()) { <span class="directory-empty">Sin carpetas</span> } }
          @if (mode() === 'drives') {
            <h3>Directorios recientes</h3>
            @for (entry of recentEntries(); track entry.path) { <ng-container *ngTemplateOutlet="directoryRow; context: { $implicit: entry }" /> }
            @empty { <span class="directory-empty">Sin directorios recientes</span> }
          }
        </div>
        <ng-template #directoryRow let-entry>
          <div class="directory-row" [class.selected]="selected()?.path === entry.path">
            <button type="button" class="directory-entry" [title]="entry.path" [attr.aria-pressed]="selected()?.path === entry.path" (click)="select(entry)" (dblclick)="browse(entry.path)" (keydown.arrowright)="expand($event, entry.path)">
              <span class="material-symbols-outlined" aria-hidden="true">{{ entry.freeBytes !== undefined || entry.path === entry.name && mode() === 'drives' ? 'hard_drive' : selected()?.path === entry.path ? 'folder_open' : 'folder' }}</span>
              <span class="directory-entry-name">@for (part of highlight(entry.name); track $index) {@if (part.match) {<mark>{{ part.text }}</mark>} @else {<ng-container>{{ part.text }}</ng-container>}}</span>
              @if (selected()?.path === entry.path) { <span class="directory-count directory-check"><span>Seleccionada</span><span class="material-symbols-outlined" aria-hidden="true">check</span></span> }
              @else if (entry.freeBytes !== undefined) { <small>{{ freeSpace(entry.freeBytes) }}</small> }
            </button>
            <button type="button" class="directory-expand" [attr.aria-label]="'Explorar ' + entry.name" (click)="browse(entry.path)"><span class="material-symbols-outlined" aria-hidden="true">chevron_right</span></button>
          </div>
        </ng-template>
        @if (listing()?.truncated) { <small>Hay más carpetas. Acota el filtro.</small> }
        @if (waiting()) { <small role="status">Cargando carpetas…</small> }
        @if (message(); as error) { <small role="status">{{ error }}</small> }
        <footer>
          @if (selected(); as destination) { <span class="directory-destination" [title]="destination.path">→ {{ destination.path }}</span> }
          @else { <button type="button" class="directory-destination" aria-label="Cancelar" (click)="dismiss()">{{ query() ? '↑↓ Navegar · Esc para cerrar' : 'Esc para cerrar' }}</button> }
          <button type="button" class="directory-confirm" [disabled]="(!selected() && (mode() !== 'folders' || !listing()?.path)) || waiting() || changing()" (click)="confirm()">{{ selected() ? 'Confirmar ↵' : 'Ir a esta carpeta' }}</button>
        </footer>
      </section>
    }
  `,
    host: { '[style.top.px]': 'offset()', '[style.--directory-row-height.px]': 'rowHeight()', '(keydown.escape)': 'escape($event)' },
})
export class DirectoryPicker {
    private static active?: DirectoryPicker;
    readonly cwd = input.required<string>();
    readonly recent = input<readonly string[]>([]);
    readonly offset = input.required<number>();
    readonly rowHeight = input.required<number>();
    readonly surfaceHeight = input.required<number>();
    readonly list = input.required<(path: string | null, search: string) => Promise<TerminalResult<DirectoryListing>>>();
    readonly change = input.required<(path: string) => Promise<TerminalResult<void>>>();
    readonly closed = output<void>();
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private readonly injector = inject(Injector);
    private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');
    private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');
    private anchor?: HTMLElement;
    protected readonly open = signal(false);
    protected readonly root = signal<string | null>(null);
    protected readonly mode = signal<'folders' | 'drives' | 'recent'>('folders');
    protected readonly home = signal<string | null>(null);
    protected readonly selected = signal<DirectoryEntry | null>(null);
    protected readonly query = signal('');
    protected readonly listing = signal<DirectoryListing | null>(null);
    protected readonly waiting = signal(false);
    protected readonly changing = signal(false);
    protected readonly message = signal('');
    private revision = 0;
    protected readonly above = signal(true);
    protected readonly availableHeight = signal(360);
    protected readonly segments = computed(() => this.pathSegments(this.cwd()));
    protected readonly explored = computed(() => this.root() ? this.pathSegments(this.root()!) : []);
    protected readonly recentEntries = computed(() => this.recent().filter(path => path.toLowerCase().includes(this.query().toLowerCase())).map(path => ({ path, name: path })));
    protected readonly entries = computed<readonly DirectoryEntry[]>(() => this.mode() === 'recent' ? this.recentEntries() : this.listing()?.entries ?? []);
    private pathSegments(value: string): DirectoryEntry[] {
        const [drive, ...pieces] = value.split('\\');
        let path = `${drive}\\`;
        return [{ path, name: drive }, ...pieces.filter(Boolean).map(name => {
            path += `${path.endsWith('\\') ? '' : '\\'}${name}`;
            return { path, name };
        })];
    }

    constructor() {
        inject(DestroyRef).onDestroy(() => { if (DirectoryPicker.active === this) DirectoryPicker.active = undefined; });
        effect(onCleanup => {
            if (!this.open()) return;
            const document = this.host.ownerDocument;
            const outside = (event: PointerEvent) => {
                if (event.target instanceof Node && !this.host.contains(event.target)) this.dismiss(false);
            };
            const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') this.escape(event); };
            let animation = 0;
            const reposition = () => { this.positionMenu(); if (this.open()) animation = requestAnimationFrame(reposition); };
            animation = requestAnimationFrame(reposition);
            document.addEventListener('pointerdown', outside, true);
            document.addEventListener('keydown', escape, true);
            onCleanup(() => {
                cancelAnimationFrame(animation);
                document.removeEventListener('pointerdown', outside, true);
                document.removeEventListener('keydown', escape, true);
                if (DirectoryPicker.active === this) DirectoryPicker.active = undefined;
                const panel = this.menu()?.nativeElement;
                if (panel?.isConnected && panel.matches(':popover-open')) panel.hidePopover();
            });
        });
        effect(onCleanup => {
            if (!this.open() || this.mode() === 'recent') return;
            const root = this.root();
            const query = this.query();
            const revision = ++this.revision;
            this.waiting.set(true);
            this.message.set('');
            const timer = setTimeout(() => {
                void this.list()(root, query).then(result => {
                    if (this.revision !== revision) return;
                    if (result.ok) { this.listing.set(result.value); this.home.set(result.value.home); }
                    else { this.listing.set(null); this.message.set(result.error.message); }
                }, () => { if (this.revision === revision) { this.listing.set(null); this.message.set('No se pudo consultar la carpeta.'); } })
                    .finally(() => { if (this.revision === revision) this.waiting.set(false); });
            }, query ? 170 : 0);
            onCleanup(() => { clearTimeout(timer); this.revision++; });
        });
    }

    private positionMenu(): void {
        const panel = this.menu()?.nativeElement;
        const anchor = this.anchor;
        if (!this.open() || !panel?.isConnected || !anchor?.isConnected) return;
        if (anchor.closest('[inert]')) { this.dismiss(false); return; }
        if (!panel.matches(':popover-open')) panel.showPopover();
        const viewport = this.host.closest('.workspace-viewport')?.getBoundingClientRect();
        const page = this.host.ownerDocument.documentElement;
        const left = Math.max(0, viewport?.left ?? 0) + 8;
        const right = Math.min(page.clientWidth, viewport?.right ?? page.clientWidth) - 8;
        const top = Math.max(0, viewport?.top ?? 0) + 8;
        const bottom = Math.min(page.clientHeight, viewport?.bottom ?? page.clientHeight) - 8;
        const rect = anchor.getBoundingClientRect();
        if (rect.bottom <= top || rect.top >= bottom || rect.right <= left || rect.left >= right) { this.dismiss(false); return; }
        const up = Math.max(0, rect.top - top - 8);
        const down = Math.max(0, bottom - rect.bottom - 8);
        const above = up >= 180 || up >= down;
        const maximum = Math.min(360, above ? up : down);
        this.above.set(above);
        this.availableHeight.set(maximum);
        // Native popovers participate in the top layer, outside transformed and
        // clipping ancestors, while retaining Angular's DOM and event ownership.
        panel.style.width = `${Math.max(0, Math.min(420, right - left))}px`;
        panel.style.maxHeight = `${maximum}px`;
        const size = panel.getBoundingClientRect();
        panel.style.left = `${Math.max(left, Math.min(rect.left, right - size.width))}px`;
        panel.style.top = `${above ? Math.max(top, rect.top - 8 - size.height) : Math.min(bottom - size.height, rect.bottom + 8)}px`;
    }

    protected show(path: string, event: MouseEvent): void {
        if (this.changing()) return;
        const anchor = event.currentTarget;
        if (!(anchor instanceof HTMLElement)) return;
        if (this.open() && this.root() === path && this.anchor === anchor) { this.dismiss(); return; }
        if (DirectoryPicker.active !== this) DirectoryPicker.active?.dismiss(false);
        DirectoryPicker.active = this;
        this.anchor = anchor;
        this.browse(path);
        this.open.set(true);
        afterNextRender(() => { this.positionMenu(); this.search()?.nativeElement.focus(); }, { injector: this.injector });
    }
    protected browse(path: string | null): void {
        if (this.changing()) return;
        const mode = path === null ? 'drives' : 'folders';
        if (this.root() !== path || this.mode() !== mode || this.query()) { this.listing.set(null); this.waiting.set(true); }
        this.mode.set(mode); this.root.set(path); this.query.set(''); this.selected.set(null);
    }
    protected openShortcut(mode: 'drives' | 'recent'): void {
        if (this.changing()) return;
        if (mode === 'drives') { this.browse(null); return; }
        this.mode.set('recent'); this.query.set(''); this.selected.set(null); this.waiting.set(false); this.message.set('');
    }
    protected select(entry: DirectoryEntry): void { if (!this.changing() && !this.waiting()) this.selected.set(entry); }
    protected expand(event: Event, path: string): void { event.preventDefault(); this.browse(path); }
    protected filter(event: Event): void { this.selected.set(null); this.query.set((event.target as HTMLInputElement).value); }
    protected clearSearch(): void { this.selected.set(null); this.query.set(''); this.search()?.nativeElement.focus(); }
    protected shortcut(event: KeyboardEvent): void {
        if (event.key === '/' && !(event.target instanceof HTMLInputElement) && !event.ctrlKey && !event.altKey && !event.metaKey) {
            event.preventDefault(); this.search()?.nativeElement.focus();
        }
        if (event.key === 'Enter' && event.target === this.search()?.nativeElement && this.selected()) {
            event.preventDefault(); void this.confirm();
        }
    }
    protected freeSpace(bytes: number): string { return `${new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(bytes / 1e9)} GB libres`; }
    protected highlight(label: string): { text: string; match: boolean }[] {
        const query = this.query();
        const index = query ? label.toLowerCase().indexOf(query.toLowerCase()) : -1;
        return index < 0 ? [{ text: label, match: false }] : [
            { text: label.slice(0, index), match: false }, { text: label.slice(index, index + query.length), match: true },
            { text: label.slice(index + query.length), match: false },
        ];
    }
    protected escape(event: Event): void { event.preventDefault(); event.stopPropagation(); this.dismiss(); }
    protected dismiss(focus = true): void {
        // Do not remove the focused input during an outside pointerdown: its focusout
        // would cancel a window drag that starts in the same event. Keep focus on a
        // surviving anchor until the clicked target applies its normal focus policy.
        if (!focus && this.host.contains(this.host.ownerDocument.activeElement)) {
            this.host.querySelector<HTMLButtonElement>('.directory-crumbs button')?.focus({ preventScroll: true });
        }
        // Complete the browser's popover focus restoration before handing focus
        // back to xterm; removing an open popover later would override that focus.
        const panel = this.menu()?.nativeElement;
        if (panel?.isConnected && panel.matches(':popover-open')) panel.hidePopover();
        if (DirectoryPicker.active === this) DirectoryPicker.active = undefined;
        this.open.set(false);
        if (focus) this.closed.emit();
    }

    protected focusFirst(event: Event): void {
        const first = this.host.querySelector<HTMLButtonElement>('.directory-entry');
        if (first) { event.preventDefault(); first.focus(); }
    }
    protected step(event: Event, direction: number): void {
        const buttons = [...this.host.querySelectorAll<HTMLButtonElement>('.directory-entry')];
        const index = buttons.findIndex(button => button === event.target);
        if (index < 0) return;
        event.preventDefault();
        if (index + direction < 0) this.search()?.nativeElement.focus();
        else buttons[index + direction]?.focus();
    }

    protected async confirm(): Promise<void> {
        const path = this.selected()?.path ?? (this.mode() === 'folders' ? this.listing()?.path : null);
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
