const PREFIX_BYTES = 1024 * 1024

/** SHA-256 of the first 1 MiB, plus byte length and page count (SDD §3.2). */
export async function fingerprint(bytes: ArrayBuffer, pageCount: number): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes.slice(0, PREFIX_BYTES))
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 32)}-${bytes.byteLength}-${pageCount}`
}
