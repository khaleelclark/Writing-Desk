'use client'

import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'
import type { Draft } from '@/lib/contracts'
import { downloadFile } from './download-file'
import { createPrintDocument } from './print-document'

function needsHtmlTable(table: HTMLTableElement) {
  const firstRow = table.rows[0]
  return !firstRow || Array.from(firstRow.cells).some(cell => cell.tagName !== 'TH') ||
    Boolean(table.querySelector('[rowspan]:not([rowspan="1"]), [colspan]:not([colspan="1"]), table'))
}

export function downloadMarkdown(draft: Draft): void {
  const title = draft.title.trim() ? draft.title : 'Untitled document'
  const source = createPrintDocument(document, draft)
  const markdown = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-' })
  markdown.use(gfm)
  markdown.addRule('strike', {
    filter: ['s', 'del'],
    replacement: content => `~~${content}~~`,
  })

  // Horizontal rules remain visible in Markdown readers as section separators.
  source.querySelectorAll('[data-page-break="true"]').forEach(node => node.replaceWith(document.createElement('hr')))
  for (const table of source.querySelectorAll('table')) {
    if (needsHtmlTable(table)) continue

    // The GFM plugin expects the first tbody immediately after any thead.
    table.querySelector(':scope > colgroup')?.remove()
  }

  markdown.addRule('tableCell', {
    filter: ['th', 'td'],
    replacement(content, node) {
      const cell = content.trim().replace(/\s*\n\s*/g, '<br>').replaceAll('|', '\\|')
      return `${node.previousSibling ? ' ' : '| '}${cell} |`
    },
  })
  markdown.addRule('complexTable', {
    filter(node) {
      return node.nodeName === 'TABLE' && needsHtmlTable(node as HTMLTableElement)
    },
    replacement(_content, node) {
      return `\n\n${(node as HTMLElement).outerHTML}\n\n`
    },
  })

  const text = markdown.turndown(source.outerHTML)
  downloadFile(title, 'md', new Blob([`${text}\n`], { type: 'text/markdown;charset=utf-8' }))
}
