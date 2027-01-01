import { FileUp } from 'lucide-react'
import { FilePickerButton } from './FilePickerButton'

export function EmptyDropzone({ onOpenFile }: { onOpenFile: (file: File) => void }) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-xl border-2 border-dashed border-slate-300 bg-white p-10 text-center">
        <FileUp className="size-10 text-slate-400" aria-hidden />
        <p className="text-lg font-medium">Drop a handout PDF here</p>
        <p className="text-sm text-slate-500">The file stays in your browser. It is not uploaded anywhere.</p>
        <FilePickerButton
          onOpenFile={onOpenFile}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Choose PDF
        </FilePickerButton>
      </div>
    </div>
  )
}
