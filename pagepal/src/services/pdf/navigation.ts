export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 3
const ZOOM_STEP = 1.2

export function clampPage(page: number, pageCount: number): number {
  if (!Number.isFinite(page)) return 1
  return Math.min(Math.max(Math.trunc(page), 1), Math.max(pageCount, 1))
}

/** Zoom is a multiple of fit-width, so 1 always means "fits the pane". */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const next = direction === 1 ? zoom * ZOOM_STEP : zoom / ZOOM_STEP
  return Math.min(Math.max(next, MIN_ZOOM), MAX_ZOOM)
}
