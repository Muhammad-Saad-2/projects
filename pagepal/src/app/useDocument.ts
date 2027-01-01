import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useCallback, useEffect, useRef, useState } from 'react'
import { fingerprint } from '../services/pdf/fingerprint'
import { clampPage } from '../services/pdf/navigation'
import { describeLoadError, loadPdf } from '../services/pdf/pdfService'
import { getDocumentRecord, putDocumentRecord } from '../services/storage/db'
import type { DocumentRecord } from '../types/domain'

interface OpenDocument {
  pdf: PDFDocumentProxy
  record: DocumentRecord
}

export function useDocument() {
  const [doc, setDoc] = useState<OpenDocument | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestRequest = useRef(0)

  const open = useCallback(async (file: File) => {
    const request = ++latestRequest.current
    setLoading(true)
    setError(null)
    try {
      const bytes = await file.arrayBuffer()
      const pdf = await loadPdf(bytes)
      const id = await fingerprint(bytes, pdf.numPages)
      // Storage can be unavailable (private windows); reading still works without it.
      const saved = await getDocumentRecord(id).catch(() => undefined)
      if (request !== latestRequest.current) return void pdf.loadingTask.destroy()

      const now = Date.now()
      setDoc({
        pdf,
        record: {
          id,
          fileName: file.name,
          pageCount: pdf.numPages,
          lastPage: clampPage(saved?.lastPage ?? 1, pdf.numPages),
          createdAt: saved?.createdAt ?? now,
          lastOpenedAt: now,
        },
      })
    } catch (e) {
      if (request === latestRequest.current) setError(describeLoadError(e))
    } finally {
      if (request === latestRequest.current) setLoading(false)
    }
  }, [])

  const goToPage = useCallback((page: number) => {
    setDoc((current) => {
      if (!current) return current
      const lastPage = clampPage(page, current.record.pageCount)
      if (lastPage === current.record.lastPage) return current
      return { ...current, record: { ...current.record, lastPage } }
    })
  }, [])

  useEffect(() => {
    if (doc) putDocumentRecord(doc.record).catch((e) => console.warn('Could not save reading position', e))
  }, [doc])

  // Free the previous PDF's worker memory once it is replaced.
  const pdf = doc?.pdf
  useEffect(() => {
    if (!pdf) return
    return () => void pdf.loadingTask.destroy()
  }, [pdf])

  return { doc, loading, error, open, goToPage }
}
