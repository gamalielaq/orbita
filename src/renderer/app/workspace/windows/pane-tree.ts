import type { SavedPane, SavedTerminal, WorkspaceSnapshot } from '../../../../shared/workspace-api';
import { PANE_MAX_DEPTH, PANE_RATIO_LIMITS, TERMINAL_VIEW_LIMIT, WORKSPACE_MAX_BYTES, WORKSPACE_PANE_LIMIT } from '../../../../shared/workspace-api.js';

export type PaneLeaf = Extract<SavedPane, { kind: 'terminal' }>;
export type PaneSplit = Extract<SavedPane, { kind: 'split' }>;
export interface PaneSize { readonly width: number; readonly height: number }
export const PANE_MIN_SIZE: PaneSize = { width: 320, height: 180 };
export const PANE_DIVIDER_SIZE = 6;

/** Match the store's formatted UTF-8 representation, including the trailing newline. */
export function paneLayoutFitsStorage(snapshot: WorkspaceSnapshot): boolean {
  return new TextEncoder().encode(JSON.stringify(snapshot, null, 2) + '\n').byteLength <= WORKSPACE_MAX_BYTES;
}

export function findPane(node: SavedPane, id: string): SavedPane | undefined {
  return node.id === id ? node : node.kind === 'split' ? findPane(node.first, id) ?? findPane(node.second, id) : undefined;
}

export function paneDepth(node: SavedPane, id: string, depth = 0): number | undefined {
  if (node.id === id) return depth;
  return node.kind === 'split' ? paneDepth(node.first, id, depth + 1) ?? paneDepth(node.second, id, depth + 1) : undefined;
}

export function paneMinimumSize(node: SavedPane): PaneSize {
  if (node.kind === 'terminal') return PANE_MIN_SIZE;
  const first = paneMinimumSize(node.first), second = paneMinimumSize(node.second);
  const extent = (a: number, b: number) => Math.ceil(Math.max(a + b, a / PANE_RATIO_LIMITS.max, b / (1 - PANE_RATIO_LIMITS.min))) + PANE_DIVIDER_SIZE;
  return node.axis === 'vertical'
    ? { width: extent(first.width, second.width), height: Math.max(first.height, second.height) }
    : { width: Math.max(first.width, second.width), height: extent(first.height, second.height) };
}

/** Extent is logical CSS pixels, excluding zoom; ratio applies to the space left by the divider. */
export function paneResizeLimits(node: PaneSplit, extent: number): { min: number; max: number } {
  const dimension = node.axis === 'vertical' ? 'width' : 'height';
  const first = paneMinimumSize(node.first)[dimension], second = paneMinimumSize(node.second)[dimension];
  const available = extent - PANE_DIVIDER_SIZE;
  if (!Number.isFinite(available) || available <= 0) return { min: node.ratio, max: node.ratio };
  const min = Math.max(PANE_RATIO_LIMITS.min, first / available);
  const max = Math.min(PANE_RATIO_LIMITS.max, 1 - second / available);
  // Parent CSS minima provide a scrollable surface large enough for both branches.
  // Keep an undersized/pre-measurement input bounded until those dimensions arrive.
  if (min > max) {
    const ratio = Math.max(PANE_RATIO_LIMITS.min, Math.min(PANE_RATIO_LIMITS.max, first / (first + second)));
    return { min: ratio, max: ratio };
  }
  return { min, max };
}

export function displayedPaneRatio(node: PaneSplit, extent: number): number {
  const { min, max } = paneResizeLimits(node, extent);
  return Math.max(min, Math.min(max, node.ratio));
}

export function paneSizeAt(node: SavedPane, target: string, available: PaneSize): PaneSize | undefined {
  if (node.kind === 'terminal') return node.id === target ? available : undefined;
  const minimum = paneMinimumSize(node);
  const size = { width: Math.max(minimum.width, available.width), height: Math.max(minimum.height, available.height) };
  if (node.id === target) return size;
  const dimension = node.axis === 'vertical' ? 'width' : 'height';
  const extent = size[dimension] - PANE_DIVIDER_SIZE;
  const ratio = displayedPaneRatio(node, size[dimension]);
  return paneSizeAt(node.first, target, { ...size, [dimension]: extent * ratio }) ??
    paneSizeAt(node.second, target, { ...size, [dimension]: extent * (1 - ratio) });
}

export function paneKeyboardRatio(node: PaneSplit, extent: number, key: string, fine = false): number | undefined {
  const negative = node.axis === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
  const positive = node.axis === 'vertical' ? 'ArrowRight' : 'ArrowDown';
  if (key !== negative && key !== positive && key !== 'Home' && key !== 'End') return undefined;
  const { min, max } = paneResizeLimits(node, extent);
  if (min === max) return node.ratio;
  const step = fine ? 0.01 : 0.05;
  const next = key === 'Home' ? min : key === 'End' ? max : displayedPaneRatio(node, extent) + (key === negative ? -step : step);
  return Math.max(min, Math.min(max, next));
}

export function canSplitPane(node: SavedPane, target: string, options: {
  readonly leafCount: number; readonly liveCount: number; readonly axis: PaneSplit['axis']; readonly size?: PaneSize;
}): boolean {
  const depth = paneDepth(node, target);
  const { leafCount, liveCount, axis, size } = options;
  return findPane(node, target)?.kind === 'terminal' && depth !== undefined && depth < PANE_MAX_DEPTH &&
    Number.isInteger(leafCount) && leafCount >= paneLeaves(node).length && leafCount < WORKSPACE_PANE_LIMIT &&
    Number.isInteger(liveCount) && liveCount >= 0 && liveCount < TERMINAL_VIEW_LIMIT && !!size &&
    Number.isFinite(size.width) && Number.isFinite(size.height) &&
    size.width >= PANE_MIN_SIZE.width * (axis === 'vertical' ? 2 : 1) + (axis === 'vertical' ? PANE_DIVIDER_SIZE : 0) &&
    size.height >= PANE_MIN_SIZE.height * (axis === 'horizontal' ? 2 : 1) + (axis === 'horizontal' ? PANE_DIVIDER_SIZE : 0);
}

export function paneLeaves(node: SavedPane): readonly PaneLeaf[] {
  return node.kind === 'terminal' ? [node] : [...paneLeaves(node.first), ...paneLeaves(node.second)];
}

export function splitPane(node: SavedPane, target: string, axis: 'vertical' | 'horizontal', id: string, terminal: SavedTerminal, splitId: string): SavedPane {
  const depth = paneDepth(node, target);
  if (depth === undefined || depth >= PANE_MAX_DEPTH || paneLeaves(node).length >= WORKSPACE_PANE_LIMIT ||
      findPane(node, target)?.kind !== 'terminal' || findPane(node, id) || findPane(node, splitId) || id === splitId ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(id) || !/^[a-zA-Z0-9_-]{1,64}$/.test(splitId)) return node;
  return insertSplit(node, target, axis, id, terminal, splitId);
}

function insertSplit(node: SavedPane, target: string, axis: PaneSplit['axis'], id: string, terminal: SavedTerminal, splitId: string): SavedPane {
  if (node.kind === 'terminal') return node.id === target
    ? { kind: 'split', id: splitId, axis, ratio: 0.5, first: node, second: { kind: 'terminal', id, terminal } }
    : node;
  const first = insertSplit(node.first, target, axis, id, terminal, splitId);
  const second = insertSplit(node.second, target, axis, id, terminal, splitId);
  return first === node.first && second === node.second ? node : { ...node, first, second };
}

export function removePane(node: SavedPane, target: string): SavedPane | null {
  if (node.kind === 'terminal') return node.id === target ? null : node;
  const first = removePane(node.first, target);
  const second = removePane(node.second, target);
  if (!first) return second;
  if (!second) return first;
  return first === node.first && second === node.second ? node : { ...node, first, second };
}

export function resizePane(node: SavedPane, id: string, ratio: number): SavedPane {
  if (node.kind === 'terminal' || !Number.isFinite(ratio)) return node;
  if (node.id === id) {
    const next = Math.max(PANE_RATIO_LIMITS.min, Math.min(PANE_RATIO_LIMITS.max, ratio));
    return next === node.ratio ? node : { ...node, ratio: next };
  }
  const first = resizePane(node.first, id, ratio);
  const second = resizePane(node.second, id, ratio);
  return first === node.first && second === node.second ? node : { ...node, first, second };
}

export function withPaneTerminals(node: SavedPane, configuration: (id: string) => SavedTerminal): SavedPane {
  return node.kind === 'terminal' ? { ...node, terminal: configuration(node.id) }
    : { ...node, first: withPaneTerminals(node.first, configuration), second: withPaneTerminals(node.second, configuration) };
}

/** One cancellable pointer transaction; callers also cancel on workspace/tree lifecycle changes. */
export function bindPaneResize(divider: HTMLElement, pointer: number, callbacks: {
  move(event: PointerEvent): void; finish(commit: boolean): void; release(): void;
}): (() => void) | undefined {
  try { divider.setPointerCapture(pointer); }
  catch { callbacks.release(); return undefined; }
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let finished = false;
  const finish = (commit: boolean) => {
    if (finished) return;
    finished = true;
    controller.abort();
    try { callbacks.finish(commit); }
    finally {
      try { if (divider.hasPointerCapture(pointer)) divider.releasePointerCapture(pointer); }
      finally { callbacks.release(); }
    }
  };
  const cancel = () => finish(false);
  divider.focus({ preventScroll: true });
  divider.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    if (event.buttons & 1) callbacks.move(event);
    else cancel();
  }, options);
  divider.addEventListener('pointerup', event => {
    if (event.pointerId === pointer) { callbacks.move(event); finish(true); }
  }, options);
  divider.addEventListener('pointercancel', event => { if (event.pointerId === pointer) cancel(); }, options);
  divider.addEventListener('lostpointercapture', event => { if (event.pointerId === pointer) cancel(); }, options);
  divider.addEventListener('blur', cancel, options);
  const document = divider.ownerDocument;
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
  }, { ...options, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); }, options);
  document.defaultView?.addEventListener('blur', cancel, options);
  return cancel;
}
