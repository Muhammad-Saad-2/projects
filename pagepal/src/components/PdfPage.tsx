import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'

interface Props {
  pdf: PDFDocumentProxy
  pageNumber: number
  scale: number
}

export function PdfPage({ pdf, pageNumber, scale }: Props) {
  const holderRef = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    let task: RenderTask | undefined
    setFailed(false)

    const render = async () => {
      const page = await pdf.getPage(pageNumber)
      if (cancelled) return
      const viewport = page.getViewport({ scale })
      const ratio = window.devicePixelRatio || 1

      // Draw off-screen and swap when done, so a zoom does not flash blank.
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width * ratio)
      canvas.height = Math.floor(viewport.height * ratio)
      canvas.className = 'size-full' // stretches the old bitmap while re-rendering
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', `Page ${pageNumber}`)

      task = page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] })
      await task.promise
      if (!cancelled) holderRef.current?.replaceChildren(canvas)
    }

    render().catch((error) => {
      if (cancelled) return
      console.error(error)
      setFailed(true)
    })

    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [pdf, pageNumber, scale])

  return (
    <>
      <div ref={holderRef} className="size-full" hidden={failed} />
      {failed && <p role="alert" className="p-4 text-sm text-red-700">Page {pageNumber} could not be displayed.</p>}
    </>
  )
}
