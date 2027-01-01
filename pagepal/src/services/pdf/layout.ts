/** Geometry for the continuous-scroll viewer. Pages are stacked vertically. */
export const GAP = 16

export interface PageSize {
  width: number
  height: number
}

export interface PageBox extends PageSize {
  top: number
  scale: number
}

/** Each page is fitted to the pane width, then multiplied by zoom. */
export function layoutPages(sizes: PageSize[], paneWidth: number, zoom: number): PageBox[] {
  let top = GAP
  return sizes.map((size) => {
    const scale = (Math.max(paneWidth - GAP * 2, 100) / size.width) * zoom
    const box = { top, scale, width: size.width * scale, height: size.height * scale }
    top += box.height + GAP
    return box
  })
}

export function totalHeight(boxes: PageBox[]): number {
  const last = boxes.at(-1)
  return last ? last.top + last.height + GAP : 0
}

/** Index of the page at vertical position y; a gap belongs to the page above it. */
export function indexAt(boxes: PageBox[], y: number): number {
  let low = 0
  let high = boxes.length - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (boxes[mid].top <= y) low = mid
    else high = mid - 1
  }
  return low
}

/** The page the student is reading: the one a third of the way down the pane. */
export function currentPage(boxes: PageBox[], scrollTop: number, viewHeight: number): number {
  // The last page may be too short to ever reach that line.
  if (scrollTop > 0 && scrollTop + viewHeight >= totalHeight(boxes) - 1) return boxes.length
  return indexAt(boxes, scrollTop + viewHeight / 3) + 1
}

/** Where to scroll after a zoom or resize so the same spot stays at the top. */
export function reanchor(before: PageBox[], after: PageBox[], scrollTop: number): number {
  const i = indexAt(before, scrollTop)
  const fraction = (scrollTop - before[i].top) / before[i].height
  return after[i].top + fraction * after[i].height
}
