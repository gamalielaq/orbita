import type { Size, WorldPoint, WorldRect } from '../spatial/camera.js';

export type ResizeEdge = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export function resizeWindow(start: WorldRect, direction: ResizeEdge, delta: WorldPoint, min: Size): WorldRect {
  const right = start.x + start.width;
  const bottom = start.y + start.height;
  const x = direction.includes('w') ? Math.min(start.x + delta.x, right - min.width) : start.x;
  const y = direction.includes('n') ? Math.min(start.y + delta.y, bottom - min.height) : start.y;
  const width = direction.includes('e') ? Math.max(min.width, start.width + delta.x) : right - x;
  const height = direction.includes('s') ? Math.max(min.height, start.height + delta.y) : bottom - y;
  return { x, y, width, height };
}

export function openingRect(view: WorldRect, preferred: Size, min: Size, existing: readonly WorldRect[]): WorldRect {
  const chooseSize = (available: number, size: number, floor: number) => Math.max(floor, Math.min(size, available * 0.86));
  const width = chooseSize(view.width, preferred.width, min.width);
  const height = chooseSize(view.height, preferred.height, min.height);
  const spaceX = Math.max(0, view.width - width);
  const spaceY = Math.max(0, view.height - height);
  // Fractional slots make the cascade usable at any camera scale.
  const slots = [0.38, 0.53, 0.68, 0.23, 0.83, 0.08, 0.98];
  const occupied = new Set(existing.map(({ x, y }) => `${x}:${y}`));
  const first = { x: view.x + spaceX * slots[0], y: view.y + spaceY * slots[0], width, height };
  for (let row = 0; row < slots.length; row++) {
    for (let column = 0; column < slots.length; column++) {
      const x = view.x + spaceX * slots[(row + column) % slots.length];
      const y = view.y + spaceY * slots[column];
      if (!occupied.has(`${x}:${y}`)) return { x, y, width, height };
    }
  }
  return first;
}
