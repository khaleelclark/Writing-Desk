'use client'

import type { Draft } from '@/lib/contracts'
import { downloadFile } from './download-file'
import { createPrintDocument, documentPrintStyles, printPageRule } from './print-document'

export function downloadDraft(draft: Draft): void {
  const title = draft.title.trim() ? draft.title : 'Untitled document'
  const html = document.implementation.createHTMLDocument(title)

  const charset = html.createElement('meta')
  charset.setAttribute('charset', 'utf-8')
  html.head.prepend(charset)

  const viewport = html.createElement('meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width, initial-scale=1'
  html.head.append(viewport)

  const style = html.createElement('style')
  style.textContent = `
    ${printPageRule(draft.content)}
    ${documentPrintStyles}
    @media screen {
      body { max-width: 48rem; margin: 2rem auto; padding: 0 1rem; }
      [data-page-break="true"] { border-bottom: 1px dashed #aab4ad; }
    }
    @media print {
      html { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      body { margin: 0; }
    }
  `
  html.head.append(style)
  html.body.append(createPrintDocument(html, draft))

  const blob = new Blob(['<!doctype html>\n', html.documentElement.outerHTML], {
    type: 'text/html;charset=utf-8',
  })
  downloadFile(title, 'html', blob)
}
