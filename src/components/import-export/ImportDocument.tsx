'use client'

import { useId, useRef, useState, type ChangeEvent } from 'react'
import type { ApiError, DocumentDetail } from '@/lib/contracts'
import './import-document.css'

export default function ImportDocument({
  onImported,
}: {
  onImported: (document: DocumentDetail) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const typesId = useId()
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || importing) return

    const form = new FormData()
    form.set('file', file)
    setImporting(true)
    setError('')

    let imported: DocumentDetail
    try {
      const response = await fetch('/api/import', { method: 'POST', body: form })
      const payload: DocumentDetail | ApiError | null = await response.json().catch(() => null)
      if (!response.ok || !payload || 'error' in payload) {
        throw new Error(payload && 'error' in payload ? payload.error : 'The import could not be completed. Try again.')
      }
      imported = payload
    } catch (error) {
      setError(error instanceof TypeError
        ? 'Could not connect to import your document. Try again.'
        : error instanceof Error ? error.message : 'The import could not be completed. Try again.')
      return
    } finally {
      setImporting(false)
    }
    onImported(imported)
  }

  return (
    <div className="import-document">
      <button
        type="button"
        className="wd-button wd-button-quiet"
        aria-describedby={typesId}
        disabled={importing}
        onClick={() => input.current?.click()}
      >
        {importing ? 'Importing…' : 'Import document'}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Document file"
        accept=".txt,.md,.docx"
        onChange={handleFile}
      />
      <small id={typesId} className="wd-muted">.txt, .md, .docx</small>
      {error && <p className="wd-error" role="alert">{error}</p>}
    </div>
  )
}
