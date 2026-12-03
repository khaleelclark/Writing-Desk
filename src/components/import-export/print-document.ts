import { generateHTML } from '@tiptap/core'
import type { Draft, RichText } from '@/lib/contracts'
import { editorExtensions } from '@/lib/editor-schema'
import { pageMargin, pageSize, readPageLayout } from '@/lib/page-layout'

export function printPageRule(content: RichText) {
  const { pageFormat, pageMargins } = readPageLayout(content)
  const { width, height } = pageSize[pageFormat]
  return `@page { size: ${width.toFixed(4)}in ${height.toFixed(4)}in; margin: ${pageMargin[pageMargins]}in; }`
}

export const documentPrintStyles = `
  .print-document { color: #192922; font: 1.125rem/1.7 Georgia, serif; overflow-wrap: anywhere; }
  .print-document > h1:first-child { margin-top: 0; }
  .print-document :is(p, h1, h2, h3) { white-space: pre-wrap; }
  .print-document :is(h1, h2, h3) { line-height: 1.25; }
  .print-document :is(p, h1, h2, h3):has(span[style*='line-height']) { line-height: 1; }
  .print-document p:empty { min-height: 1em; }
  .print-document table { border-collapse: collapse; width: 100%; max-width: 100%; table-layout: fixed; }
  .print-document :is(th, td) { border: 1px solid #aab4ad; padding: .45rem .55rem; text-align: start; vertical-align: top; }
  .print-document :is(th, td) > p { margin: 0; }
  .print-document th { background: #eef2ef; }
  .print-document [data-page-break="true"] { margin: 0; padding: 0; break-after: page; }
`

export function createPrintDocument(owner: Document, draft: Draft) {
  const article = owner.createElement('article')
  article.className = 'print-document'

  const title = owner.createElement('h1')
  title.textContent = draft.title.trim() ? draft.title : 'Untitled document'
  const content = owner.createElement('main')
  content.innerHTML = generateHTML(draft.content, editorExtensions())
  for (const table of content.querySelectorAll('table')) {
    // Relative column widths keep resized tables within the printable area.
    const columns = Array.from(table.querySelectorAll<HTMLTableColElement>(':scope > colgroup > col'))
    const widths = columns.map(col => Number.parseFloat(col.style.width || col.style.minWidth) || 1)
    const total = widths.reduce((sum, width) => sum + width, 0)
    table.style.minWidth = ''
    columns.forEach((col, index) => {
      col.style.minWidth = ''
      col.style.width = `${100 * widths[index] / total}%`
    })
  }

  article.append(title, content)
  return article
}
