'use client'

import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ApiRequestError, documentPath, errorMessage, request } from '@/components/editor/api'
import DocumentEditor from '@/components/editor/DocumentEditor'
import type { DocumentDetail, SessionResponse } from '@/lib/contracts'
import '@/components/editor/writing-desk.css'

type LoadedDocument = { document: DocumentDetail; session: SessionResponse }

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>()
  const [loaded, setLoaded] = useState<LoadedDocument>()
  const [error, setError] = useState<{ title: string; message: string }>()

  useEffect(() => {
    const abort = new AbortController()
    const options = { signal: abort.signal }
    Promise.all([
      request<DocumentDetail>(`/api${documentPath(id)}`, options),
      request<SessionResponse>('/api/session', options),
    ]).then(([document, session]) => {
      setLoaded({ document, session })
    }).catch((failure: unknown) => {
      if (abort.signal.aborted) return
      if (failure instanceof ApiRequestError && failure.status === 404) {
        setError({ title: 'Document unavailable', message: 'This document could not be found or you no longer have access.' })
      } else if (failure instanceof ApiRequestError && failure.status === 401) {
        setError({ title: 'Sign in to open this document', message: 'Choose a demo account on the documents page.' })
      } else {
        setError({ title: 'Could not open the document', message: errorMessage(failure) })
      }
    })
    return () => abort.abort()
  }, [id])

  useEffect(() => {
    function refresh(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', refresh)
    return () => window.removeEventListener('pageshow', refresh)
  }, [])

  if (loaded) return <DocumentEditor document={loaded.document} session={loaded.session} />
  return (
    <main className="wd-dashboard">
      <a className="wd-back" href="/">← Documents</a>
      {error ? (
        <div role="alert" className="wd-document-error">
          <h1>{error.title}</h1>
          <p>{error.message}</p>
        </div>
      ) : <p role="status" className="wd-muted">Opening document…</p>}
    </main>
  )
}
