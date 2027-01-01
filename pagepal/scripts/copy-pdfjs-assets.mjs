// pdf.js loads CMaps, fallback fonts and image decoders at runtime. Serve them
// from our own origin so no document data depends on a third-party CDN.
import { cp, mkdir } from 'node:fs/promises'

await mkdir('public/pdfjs', { recursive: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true })
}
