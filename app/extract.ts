import { maxPages, maxText } from '../shared/library'
type Glyph = { str: string; width: number; height: number; transform: number[] }

// PDF text runs often arrive column by column. Recover rows before linearizing them.
export function rows(items: Glyph[]) {
  const lines: { y: number; items: Glyph[] }[] = []
  for (const item of items
    .filter((i) => i.str.trim())
    .sort((a, b) => b.transform[5] - a.transform[5])) {
    const y = item.transform[5]
    const last = lines.at(-1)
    if (last && Math.abs(last.y - y) < Math.max(2, item.height * 0.3)) last.items.push(item)
    else lines.push({ y, items: [item] })
  }
  return lines
    .map((line) => {
      let right = 0
      return line.items
        .sort((a, b) => a.transform[4] - b.transform[4])
        .map((g, i) => {
          const gap = g.transform[4] - right
          right = g.transform[4] + g.width
          return (
            (i === 0
              ? ''
              : gap > Math.max(10, g.height * 1.35)
                ? ' | '
                : gap > g.height * 0.1
                  ? ' '
                  : '') + g.str
          )
        })
        .join('')
    })
    .join('\n')
}

export async function extract(file: File, progress: (label: string) => void) {
  if (!/\.(pdf|txt|csv|md)$/i.test(file.name))
    throw Error('Choose a PDF, TXT, CSV or Markdown file.')
  if (file.size > 30 * 1024 * 1024) throw Error('Choose a file smaller than 30 MB.')
  if (!/\.pdf$/i.test(file.name)) {
    const text = await file.text()
    if (text.includes('\0') || !text.trim()) throw Error('Choose a readable UTF-8 text file.')
    if (text.length > maxText) throw Error('The document exceeds 1.2 million characters.')
    return [text]
  }
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const task = pdf.getDocument({ data: await file.arrayBuffer() })
  try {
    const doc = await task.promise
    if (doc.numPages > maxPages) throw Error('Choose a PDF with up to 500 pages.')
    const pages: string[] = []
    let size = 0
    for (let i = 1; i <= doc.numPages; i++) {
      progress('Reading page ' + i + ' of ' + doc.numPages)
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      const text = rows(content.items.filter((item) => 'str' in item))
      page.cleanup()
      size += text.length
      if (size > maxText) throw Error('The document exceeds 1.2 million characters.')
      pages.push(text)
    }
    if (!size) throw Error('No readable text found. Scanned PDFs need OCR first.')
    return pages
  } finally {
    await task.destroy()
  }
}
