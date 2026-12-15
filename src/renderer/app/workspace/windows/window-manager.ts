import { signal } from '@angular/core';
import type { Size, WorldPoint, WorldRect } from '../spatial/camera.js';
import { openingRect } from './window-geometry.js';

export interface SpatialWindow extends WorldRect {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly order: number;
}

export class SpatialWindowManager {
  private readonly state = signal<readonly SpatialWindow[]>([]);
  readonly windows = this.state.asReadonly();
  private readonly selection = signal<string | null>(null);
  readonly activeId = this.selection.asReadonly();
  constructor(readonly minSize: Size, private readonly initialSize: Size) {}

  get(id: string): SpatialWindow | undefined { return this.windows().find(window => window.id === id); }

  restore(windows: readonly SpatialWindow[], activeId: string | null): void {
    this.state.set(windows);
    this.selection.set(activeId);
  }

  create(kind: string, title: string, visibleArea: WorldRect): SpatialWindow {
    const windows = this.windows();
    const window = { ...openingRect(visibleArea, this.initialSize, this.minSize, windows),
      id: crypto.randomUUID(), kind, title, order: windows.length + 1 };
    this.state.set([...windows, window]);
    this.selection.set(window.id);
    return window;
  }

  move(id: string, point: WorldPoint): void {
    const window = this.get(id);
    if (window) this.setGeometry(id, { ...window, x: point.x, y: point.y });
  }

  setGeometry(id: string, rect: WorldRect): void {
    if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) return;
    const { x, y } = rect;
    const width = Math.max(this.minSize.width, rect.width);
    const height = Math.max(this.minSize.height, rect.height);
    this.patch(id, window => window.x === x && window.y === y && window.width === width && window.height === height
      ? window : { ...window, x, y, width, height });
  }

  rename(id: string, title: string): void {
    this.patch(id, window => window.title === title ? window : { ...window, title });
  }

  select(id: string): void {
    const selected = this.get(id);
    if (!selected) return;
    this.selection.set(id);
    const windows = this.windows();
    if (selected.order === windows.length) return;
    this.state.set(windows.map(window => window.id === id ? { ...window, order: windows.length }
      : window.order > selected.order ? { ...window, order: window.order - 1 } : window));
  }

  close(id: string): void {
    const closed = this.get(id);
    if (!closed) return;
    const windows = this.windows().filter(window => window.id !== id)
      .map(window => window.order > closed.order ? { ...window, order: window.order - 1 } : window);
    this.state.set(windows);
    if (this.activeId() === id) this.selection.set(windows.find(window => window.order === windows.length)?.id ?? null);
  }

  private patch(id: string, update: (window: SpatialWindow) => SpatialWindow): void {
    const original = this.get(id);
    if (!original) return;
    const next = update(original);
    if (next !== original) this.state.update(windows => windows.map(window => window === original ? next : window));
  }
}
