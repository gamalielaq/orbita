export interface WorldPoint { readonly x: number; readonly y: number }
export interface ScreenPoint { readonly x: number; readonly y: number }
export interface Size { readonly width: number; readonly height: number }
export interface WorldRect extends WorldPoint, Size {}

// x/y place the world origin in viewport CSS pixels; scale is unitless.
export interface Camera extends ScreenPoint { readonly scale: number }
export interface ZoomLimits { readonly min: number; readonly max: number }

export const INITIAL_CAMERA: Camera = Object.freeze({ x: 0, y: 0, scale: 1 });
export const ZOOM_LIMITS: ZoomLimits = { min: 0.1, max: 4 };
export const FIT_MARGIN = 48;

export function worldToScreen(point: WorldPoint, camera: Camera): ScreenPoint {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

export function screenToWorld(point: ScreenPoint, camera: Camera): WorldPoint {
  return { x: (point.x - camera.x) / camera.scale, y: (point.y - camera.y) / camera.scale };
}

export function clientToScreen(client: ScreenPoint, viewportOrigin: ScreenPoint): ScreenPoint {
  return { x: client.x - viewportOrigin.x, y: client.y - viewportOrigin.y };
}

export function panCamera(camera: Camera, delta: ScreenPoint): Camera {
  return { x: camera.x + delta.x, y: camera.y + delta.y, scale: camera.scale };
}

export function zoomAt(camera: Camera, anchor: ScreenPoint, targetScale: number, limits: ZoomLimits): Camera {
  const scale = Math.min(limits.max, Math.max(limits.min, targetScale));
  if (scale === camera.scale) return camera;
  const world = screenToWorld(anchor, camera);
  return { scale, x: anchor.x - world.x * scale, y: anchor.y - world.y * scale };
}

export function fitCamera(items: readonly WorldRect[], viewport: Size, margin: number, limits: ZoomLimits): Camera | null {
  if (!items.length || viewport.width <= 0 || viewport.height <= 0) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const item of items) {
    left = Math.min(left, item.x);
    top = Math.min(top, item.y);
    right = Math.max(right, item.x + item.width);
    bottom = Math.max(bottom, item.y + item.height);
  }
  const available = (size: number) => size - 2 * Math.min(Math.max(0, margin), size / 4);
  const target = Math.min(available(viewport.width) / (right - left), available(viewport.height) / (bottom - top));
  const scale = Math.min(limits.max, Math.max(limits.min, target));
  return {
    x: viewport.width / 2 - (left + right) / 2 * scale,
    y: viewport.height / 2 - (top + bottom) / 2 * scale,
    scale,
  };
}

export function wheelPixels(delta: number, mode: number, viewportHeight: number): number {
  const pixels = delta * (mode === 1 ? 16 : mode === 2 ? viewportHeight : 1);
  return Math.min(240, Math.max(-240, pixels));
}
