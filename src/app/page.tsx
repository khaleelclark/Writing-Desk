'use client'

import { useEffect, useState } from 'react'
import ImportDocument from '@/components/import-export/ImportDocument'
import { documentPath, errorMessage, jsonRequest, request } from '@/components/editor/api'
import type { DocumentDetail, DocumentList, DocumentSummary, SessionResponse } from '@/lib/contracts'
import { emptyDocument } from '@/lib/contracts'
import '@/components/editor/writing-desk.css'

function openDocument(document: DocumentDetail) {
  window.location.assign(documentPath(document.id))
}

const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

function DocumentSection({ title, documents, shared = false }: {
  title: string
  documents: DocumentSummary[]
  shared?: boolean
}) {
  return (
    <section aria-label={title}>
      <h2 className="wd-section-title">{title}</h2>
      {documents.length ? (
        <ul className="wd-documents">
          {documents.map((document) => (
            <li key={document.id}>
              <a className="wd-document-link" href={documentPath(document.id)}>
                <span className="wd-file-icon" aria-hidden="true" />
                <span className="wd-document-name">
                  <strong>{document.title}</strong>
                  {shared && <small>Shared by {document.ownerName}</small>}
                </span>
                <time dateTime={document.updatedAt}>{shortDate.format(new Date(document.updatedAt))}</time>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="wd-empty">{shared ? 'No documents have been shared with you yet.' : 'Create or import a document to get started.'}</p>
      )}
    </section>
  )
}

export default function HomePage() {
  const [session, setSession] = useState<SessionResponse>()
  const [documents, setDocuments] = useState<DocumentList>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const abort = new AbortController()
    async function load() {
      try {
        const nextSession = await request<SessionResponse>('/api/session', { signal: abort.signal })
        setSession(nextSession)
        if (nextSession.user) {
          setDocuments(await request<DocumentList>('/api/documents', { signal: abort.signal }))
        }
      } catch (failure) {
        if (!abort.signal.aborted) setError(errorMessage(failure))
      }
    }
    void load()
    return () => abort.abort()
  }, [])

  // Refresh the list and session when the browser restores a page from its back/forward cache.
  useEffect(() => {
    function refresh(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', refresh)
    return () => window.removeEventListener('pageshow', refresh)
  }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function signIn(userId: string) {
    void run(async () => {
      const nextSession = await request<SessionResponse>('/api/session', jsonRequest('POST', { userId }))
      setSession(nextSession)
      setDocuments(await request<DocumentList>('/api/documents'))
    })
  }

  function signOut() {
    void run(async () => {
      await request<void>('/api/session', { method: 'DELETE' })
      setDocuments(undefined)
      setSession((current) => current && { ...current, user: null })
    })
  }

  function createDocument() {
    void run(async () => {
      openDocument(await request<DocumentDetail>('/api/documents', jsonRequest('POST', {
        title: 'Untitled document', content: emptyDocument,
      })))
    })
  }

  return (
    <div className="wd-shell">
      <header className="wd-topbar">
        <div className="wd-topbar-content">
          <span className="wd-brand"><span className="wd-brand-mark" aria-hidden="true" />Writing Desk</span>
          {session?.user && (
            <div className="wd-account">
              <span>{session.user.name}</span>
              <button type="button" className="wd-button wd-button-quiet" disabled={busy} onClick={signOut}>Sign out</button>
            </div>
          )}
        </div>
      </header>
      <main className="wd-dashboard">
        {error && (
          <div className="wd-error" role="alert">
            {error}{(!session || (session.user && !documents)) && (
              <button type="button" className="wd-button wd-button-quiet" onClick={() => window.location.reload()}>Try again</button>
            )}
          </div>
        )}
        {!session && !error && <p role="status" className="wd-muted">Loading Writing Desk…</p>}
        {session && !session.user && (
          <section className="wd-signin">
            <h1>Sign in to Writing Desk</h1>
            <p>Choose a demo account to start writing or open a shared document.</p>
            <div className="wd-actions">
              {session.demoUsers.map((user) => (
                <button type="button" className="wd-button wd-button-primary" key={user.id} disabled={busy} onClick={() => signIn(user.id)}>
                  Sign in as {user.name}
                </button>
              ))}
            </div>
          </section>
        )}
        {session?.user && (
          <>
            <div className="wd-dashboard-heading">
              <h1>Documents</h1>
              <div className="wd-actions">
                <button type="button" className="wd-button wd-button-primary" disabled={busy} onClick={createDocument}>New document</button>
                <ImportDocument onImported={openDocument} />
              </div>
            </div>
            {documents ? (
              <div className="wd-document-sections">
                <DocumentSection title="My documents" documents={documents.myDocuments} />
                <DocumentSection title="Shared with me" documents={documents.sharedWithMe} shared />
              </div>
            ) : !error && <p role="status" className="wd-muted">Loading documents…</p>}
          </>
        )}
      </main>
    </div>
  )
}
