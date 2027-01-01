import type { ReactNode } from 'react'

interface Props {
  onOpenFile: (file: File) => void
  className: string
  children: ReactNode
}

export function FilePickerButton({ onOpenFile, className, children }: Props) {
  return (
    <label className={`cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500 ${className}`}>
      {children}
      <input
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // allow picking the same file again
          if (file) onOpenFile(file)
        }}
      />
    </label>
  )
}
