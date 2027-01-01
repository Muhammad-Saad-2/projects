import { ChevronLeft, ChevronRight, FolderOpen, PanelRight, ZoomIn, ZoomOut } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DocumentRecord } from '../types/domain'
import { FilePickerButton } from './FilePickerButton'

interface Props {
  record?: DocumentRecord
  zoom: number
  whiteboardOpen: boolean
  onOpenFile: (file: File) => void
  onGoToPage: (page: number) => void
  onZoom: (direction: 1 | -1) => void
  onFitWidth: () => void
  onToggleWhiteboard: () => void
}

export function TopBar(props: Props) {
  const { record, zoom, onGoToPage } = props
  return (
    <header className="flex items-center gap-4 border-b border-slate-200 bg-white px-4 py-2">
      <h1 className="font-semibold">PagePal</h1>
      <FilePickerButton
        onOpenFile={props.onOpenFile}
        className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-slate-100"
      >
        <FolderOpen className="size-4 shrink-0" aria-hidden />
        <span className="max-w-64 truncate">{record?.fileName ?? 'Open PDF'}</span>
      </FilePickerButton>

      {record && (
        <>
          <nav aria-label="Pages" className="flex items-center gap-1 text-sm">
            <IconButton label="Previous page" disabled={record.lastPage <= 1} onClick={() => onGoToPage(record.lastPage - 1)}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const input = event.currentTarget.elements.namedItem('page') as HTMLInputElement
                onGoToPage(Number(input.value))
                input.blur()
              }}
            >
              {/* Keyed so the field resets when the page changes by other means. */}
              <input
                key={record.lastPage}
                name="page"
                aria-label="Page number"
                inputMode="numeric"
                defaultValue={record.lastPage}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => (e.target.value = String(record.lastPage))}
                className="w-14 rounded border border-slate-300 px-1 py-0.5 text-center"
              />
            </form>
            <span className="text-slate-500">/ {record.pageCount}</span>
            <IconButton label="Next page" disabled={record.lastPage >= record.pageCount} onClick={() => onGoToPage(record.lastPage + 1)}>
              <ChevronRight className="size-4" />
            </IconButton>
          </nav>
          <div className="flex items-center gap-1 text-sm">
            <IconButton label="Zoom out" onClick={() => props.onZoom(-1)}>
              <ZoomOut className="size-4" />
            </IconButton>
            <button type="button" title="Fit width" onClick={props.onFitWidth} className="w-14 rounded py-1 hover:bg-slate-100">
              {Math.round(zoom * 100)}%
            </button>
            <IconButton label="Zoom in" onClick={() => props.onZoom(1)}>
              <ZoomIn className="size-4" />
            </IconButton>
          </div>
        </>
      )}

      <div className="ml-auto">
        <IconButton label="Toggle whiteboard" pressed={props.whiteboardOpen} onClick={props.onToggleWhiteboard}>
          <PanelRight className="size-4" />
        </IconButton>
      </div>
    </header>
  )
}

function IconButton(props: {
  label: string
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      onClick={props.onClick}
      className="rounded p-1.5 hover:bg-slate-100 disabled:opacity-30 aria-pressed:bg-slate-200"
    >
      {props.children}
    </button>
  )
}
