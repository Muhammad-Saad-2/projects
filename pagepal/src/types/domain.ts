/** Domain contracts from SDD §5. Add each one when its module is built. */
export interface DocumentRecord {
  /** Fast fingerprint of the file; see services/pdf/fingerprint.ts */
  id: string
  fileName: string
  pageCount: number
  lastPage: number
  createdAt: number
  lastOpenedAt: number
}
