import { describe, expect, it } from 'vitest'
import { clampPage, MAX_ZOOM, MIN_ZOOM, stepZoom } from './navigation'

describe('clampPage', () => {
  it('keeps pages inside the document', () => {
    expect(clampPage(0, 10)).toBe(1)
    expect(clampPage(11, 10)).toBe(10)
    expect(clampPage(3.7, 10)).toBe(3)
    expect(clampPage(Number('abc'), 10)).toBe(1)
  })
})

describe('stepZoom', () => {
  it('stays within limits', () => {
    expect(stepZoom(MAX_ZOOM, 1)).toBe(MAX_ZOOM)
    expect(stepZoom(MIN_ZOOM, -1)).toBe(MIN_ZOOM)
    expect(stepZoom(1, 1)).toBeGreaterThan(1)
  })
})
