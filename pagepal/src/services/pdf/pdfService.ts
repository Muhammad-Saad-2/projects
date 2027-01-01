import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`

export function loadPdf(bytes: ArrayBuffer): Promise<PDFDocumentProxy> {
  return getDocument({
    // pdf.js transfers (detaches) the buffer it is given, so hand it a copy.
    data: new Uint8Array(bytes.slice(0)),
    cMapUrl: `${ASSETS}cmaps/`,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    wasmUrl: `${ASSETS}wasm/`,
    iccUrl: `${ASSETS}iccs/`,
  }).promise
}

export function describeLoadError(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  if (name === 'PasswordException') return 'This PDF is password-protected. Remove the password and try again.'
  if (name === 'InvalidPDFException') return 'This file is not a valid PDF, or it is damaged.'
  return `Could not open this PDF. ${error instanceof Error ? error.message : ''}`.trim()
}
