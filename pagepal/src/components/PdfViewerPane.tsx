import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import { currentPage, GAP, indexAt, layoutPages, reanchor, totalHeight, type PageBox, type PageSize } from '../services/pdf/layout'
import { clampPage } from '../services/pdf/navigation'
import { PdfPage } from './PdfPage'

export interface ViewerHandle {
  scrollToPage: (page: number) => void
}

interface Props {
  pdf: PDFDocumentProxy
  initialPage: number
  zoom: number
  /** Called when scrolling brings a different page into reading position. */
  onPageChange: (page: number) => void
  ref?: Ref<ViewerHandle>
}

export function PdfViewerPane({ pdf, initialPage, zoom, onPageChange, ref }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [pane, setPane] = useState({ width: 0, height: 0 })
  const [sizes, setSizes] = useState<PageSize[]>()
  const [scrollTop, setScrollTop] = useState(0)
  const [failed, setFailed] = useState(false)

  const previousBoxes = useRef<PageBox[]>(undefined)
  const lastScrollTop = useRef(0)
  /** Set by our own scrolling, so it is not mistaken for the student scrolling. */
  const ignoreScrollTop = useRef<number>(undefined)
  const startPage = useRef(initialPage)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setPane({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }),
    )
    observer.observe(scrollRef.current!)
    return () => observer.disconnect()
  }, [])

  // Every page's size is needed up front so the scrollbar and jumps are exact.
  useEffect(() => {
    let cancelled = false
    const measure = async () => {
      const result: PageSize[] = []
      for (let n = 1; n <= pdf.numPages; n++) {
        const { width, height } = (await pdf.getPage(n)).getViewport({ scale: 1 })
        if (cancelled) return
        result.push({ width, height })
      }
      setSizes(result)
    }
    measure().catch((error) => {
      if (cancelled) return
      console.error(error)
      setFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [pdf])

  const boxes = useMemo(
    () => (sizes && pane.width ? layoutPages(sizes, pane.width, zoom) : undefined),
    [sizes, pane.width, zoom],
  )

  const scrollTo = (top: number) => {
    const element = scrollRef.current!
    element.scrollTop = top
    // Read back: the browser clamps and rounds.
    if (element.scrollTop !== lastScrollTop.current) ignoreScrollTop.current = element.scrollTop
    lastScrollTop.current = element.scrollTop
    setScrollTop(element.scrollTop)
  }

  const topOfPage = (all: PageBox[], page: number) => all[clampPage(page, all.length) - 1].top - GAP

  useLayoutEffect(() => {
    if (!boxes) return
    const before = previousBoxes.current
    previousBoxes.current = boxes
    scrollTo(before ? reanchor(before, boxes, lastScrollTop.current) : topOfPage(boxes, startPage.current))
  }, [boxes])

  useImperativeHandle(
    ref,
    () => ({
      scrollToPage: (page) => {
        if (boxes) scrollTo(topOfPage(boxes, page))
        else startPage.current = page
      },
    }),
    [boxes],
  )

  const onScroll = () => {
    const top = scrollRef.current!.scrollTop
    lastScrollTop.current = top
    setScrollTop(top)
    const ours = top === ignoreScrollTop.current
    ignoreScrollTop.current = undefined
    if (!ours && boxes) onPageChange(currentPage(boxes, top, pane.height))
  }

  // Draw only what is on screen plus one screen either side.
  const first = boxes ? indexAt(boxes, scrollTop - pane.height) : 0
  const last = boxes ? indexAt(boxes, scrollTop + pane.height * 2) : -1
  const contentWidth = boxes ? Math.max(pane.width, ...boxes.map((box) => box.width + GAP * 2)) : pane.width

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      tabIndex={0}
      aria-label="Document"
      className="h-full overflow-auto [overflow-anchor:none] [scrollbar-gutter:stable]"
    >
      {failed && <p role="alert" className="p-4 text-sm text-red-700">This PDF's pages could not be read.</p>}
      {boxes && (
        <div className="relative" style={{ width: contentWidth, height: totalHeight(boxes) }}>
          {boxes.slice(first, last + 1).map((box, i) => (
            <div
              key={first + i}
              className="absolute bg-white shadow-md"
              style={{ top: box.top, left: (contentWidth - box.width) / 2, width: box.width, height: box.height }}
            >
              <PdfPage pdf={pdf} pageNumber={first + i + 1} scale={box.scale} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
