import type { ScreenPoint, Size, WorldPoint, WorldRect } from '../spatial/camera.js';

export type ResizeEdge = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

// Coordinates and slop are CSS screen pixels, never scaled world units.
export function outsideResizeEdge(rect: ScreenPoint & Size, point: ScreenPoint, slop = 7): ResizeEdge | undefined {
  const right = rect.x + rect.width, bottom = rect.y + rect.height;
  if (point.x < rect.x - slop || point.x > right + slop || point.y < rect.y - slop || point.y > bottom + slop ||
      point.x >= rect.x && point.x <= right && point.y >= rect.y && point.y <= bottom) return undefined;
  const north = point.y < rect.y + slop, south = point.y > bottom - slop;
  const west = point.x < rect.x + slop, east = point.x > right - slop;
  if (north) return west ? 'nw' : east ? 'ne' : 'n';
  if (south) return west ? 'sw' : east ? 'se' : 's';
  return west ? 'w' : 'e';
}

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
