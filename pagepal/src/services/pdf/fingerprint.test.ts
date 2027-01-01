import { describe, expect, it } from 'vitest'
import { fingerprint } from './fingerprint'

const bytes = (...values: number[]) => new Uint8Array(values).buffer

describe('fingerprint', () => {
  it('is stable for the same file', async () => {
    expect(await fingerprint(bytes(1, 2, 3), 4)).toBe(await fingerprint(bytes(1, 2, 3), 4))
  })

  it('differs when content or page count differs', async () => {
    const base = await fingerprint(bytes(1, 2, 3), 4)
    expect(await fingerprint(bytes(1, 2, 4), 4)).not.toBe(base)
    expect(await fingerprint(bytes(1, 2, 3), 5)).not.toBe(base)
  })
})
