type Area = { x: number; y: number; width: number; height: number };

export const MIN_W = 720;
export const MIN_H = 560;

/** Saved window size/position, moved onto a connected screen if its monitor is gone or it is off-screen. */
export function placeWindow(
  saved: { x?: number; y?: number; width?: number; height?: number } | null,
  areas: Area[],
  primary: Area,
): { x?: number; y?: number; width: number; height: number } {
  const width = Math.max(MIN_W, Math.min(saved?.width ?? 1280, primary.width));
  const height = Math.max(MIN_H, Math.min(saved?.height ?? 820, primary.height));
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const x = saved.x as number;
    const y = saved.y as number;
    // Visible = at least 120x40 px of the title-bar area lies on some screen, so it can be grabbed and moved.
    const area = areas.find(
      (a) => Math.min(x + width, a.x + a.width) - Math.max(x, a.x) >= 120 && Math.min(y + 40, a.y + a.height) - Math.max(y, a.y) >= 40,
    );
    // Keep the whole window on that screen (it may be smaller than the window's saved size).
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
    if (area) return { x: clamp(x, area.x, area.x + area.width - width), y: clamp(y, area.y, area.y + area.height - height), width, height };
  }
  return { x: Math.round(primary.x + (primary.width - width) / 2), y: Math.round(primary.y + (primary.height - height) / 2), width, height };
}
