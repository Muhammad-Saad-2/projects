import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { EmptyDropzone } from '../components/EmptyDropzone'
import { PdfViewerPane, type ViewerHandle } from '../components/PdfViewerPane'
import { TopBar } from '../components/TopBar'
import { WhiteboardPane } from '../components/WhiteboardPane'
import { stepZoom } from '../services/pdf/navigation'
import { useDocument } from './useDocument'

export function App() {
  const { doc, loading, error, open, goToPage } = useDocument()
  const [zoom, setZoom] = useState(1)
  const [whiteboardOpen, setWhiteboardOpen] = useState(() => window.innerWidth >= 1024)
  const page = doc?.record.lastPage
  const viewerRef = useRef<ViewerHandle>(null)

  /** Explicit navigation moves the viewer; scrolling only reports the page. */
  const jumpTo = useCallback(
    (target: number) => {
      viewerRef.current?.scrollToPage(target)
      goToPage(target)
    },
    [goToPage],
  )

  useEffect(() => {
    if (page === undefined) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (target.isContentEditable || target.matches('input, textarea, select')) return
      if (event.key === 'ArrowLeft') jumpTo(page - 1)
      else if (event.key === 'ArrowRight') jumpTo(page + 1)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [page, jumpTo])

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (file) void open(file)
  }

  return (
    <div
      className="flex h-full flex-col bg-slate-100 text-slate-900"
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <TopBar
        record={doc?.record}
        zoom={zoom}
        whiteboardOpen={whiteboardOpen}
        onOpenFile={open}
        onGoToPage={jumpTo}
        onZoom={(direction) => setZoom((z) => stepZoom(z, direction))}
        onFitWidth={() => setZoom(1)}
        onToggleWhiteboard={() => setWhiteboardOpen((v) => !v)}
      />
      {error && (
        <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {loading && (
        <p role="status" className="border-b border-slate-200 bg-white px-4 py-2 text-sm text-slate-600">
          Opening PDF…
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-[2]">
          {doc ? (
            <PdfViewerPane
              key={doc.record.id}
              ref={viewerRef}
              pdf={doc.pdf}
              initialPage={doc.record.lastPage}
              zoom={zoom}
              onPageChange={goToPage}
            />
          ) : (
            <EmptyDropzone onOpenFile={open} />
          )}
        </main>
        {whiteboardOpen && <WhiteboardPane />}
      </div>
    </div>
  )
}
