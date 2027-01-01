import { describe, expect, it } from 'vitest'
import { currentPage, GAP, indexAt, layoutPages, reanchor, totalHeight } from './layout'

const sizes = Array.from({ length: 5 }, () => ({ width: 100, height: 200 }))
const boxes = layoutPages(sizes, 100 + GAP * 2, 1) // scale 1

describe('layout', () => {
  it('stacks pages with gaps', () => {
    expect(boxes[0].top).toBe(GAP)
    expect(boxes[1].top).toBe(GAP * 2 + 200)
    expect(totalHeight(boxes)).toBe(5 * 200 + 6 * GAP)
  })

  it('finds the page at a position', () => {
    expect(indexAt(boxes, 0)).toBe(0)
    expect(indexAt(boxes, boxes[2].top)).toBe(2)
    expect(indexAt(boxes, boxes[2].top - 1)).toBe(1)
    expect(indexAt(boxes, 1e9)).toBe(4)
  })

  it('reports the page being read, including both ends', () => {
    expect(currentPage(boxes, 0, 300)).toBe(1)
    expect(currentPage(boxes, boxes[2].top, 300)).toBe(3)
    expect(currentPage(boxes, totalHeight(boxes) - 600, 600)).toBe(5)
  })

  it('keeps the same spot across zoom', () => {
    const zoomed = layoutPages(sizes, 100 + GAP * 2, 2)
    expect(reanchor(boxes, zoomed, boxes[2].top + 50)).toBe(zoomed[2].top + 100)
  })
})
