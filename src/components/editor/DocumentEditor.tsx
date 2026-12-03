'use client'

import { EditorContent, useEditor } from '@tiptap/react'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { downloadDraft } from '@/components/import-export/download-draft'
import { downloadMarkdown } from '@/components/import-export/download-markdown'
import { maxTitleLength, type DocumentDetail, type Draft, type RichText, type SaveAcknowledgement, type SessionResponse } from '@/lib/contracts'
import { editorExtensions } from '@/lib/editor-schema'
import { ApiRequestError, documentPath, errorMessage, jsonRequest, request } from './api'
import { createAutosave, initialSaveState } from './autosave'

import PageControls, { type EditorZoom } from './PageControls'
import RichToolbar from './RichToolbar'

const PagePreview = dynamic(() => import('@/components/import-export/PagePreview'), {
  ssr: false,
  loading: () => <p role="status" className="wd-muted">Loading pages…</p>,
})

function ShareControl({ document, session }: { document: DocumentDetail; session: SessionResponse }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [viewerIds, setViewerIds] = useState(document.viewerIds)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const potentialViewers = session.demoUsers.filter((user) => user.id !== session.user?.id)

  async function setAccess(viewerId: string, allowed: boolean) {
    setBusy(true)
    setError('')
    try {
      const result = await request<{ viewerIds: string[] }>(`/api${documentPath(document.id)}/sharing`,
        jsonRequest('PUT', { viewerId, allowed }))
      setViewerIds(result.viewerIds)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="wd-button" onClick={() => dialog.current?.showModal()}>Share</button>
      <dialog ref={dialog} className="wd-dialog" aria-labelledby="wd-share-title">
        <div className="wd-dialog-heading">
          <h2 id="wd-share-title">Share document</h2>
          <button type="button" className="wd-button wd-button-quiet" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p>Give another demo user permission to read this document.</p>
        {error && <p className="wd-error" role="alert">{error}</p>}
        <ul className="wd-viewers">
          {potentialViewers.map((user) => {
            const allowed = viewerIds.includes(user.id)
            return (
              <li key={user.id}>
                <div>
                  <strong>{user.name}</strong>
                  <small aria-live="polite">{allowed ? 'Can view' : 'No access'}</small>
                </div>
                <button type="button" className="wd-button" disabled={busy}
                  aria-label={allowed ? `Revoke access from ${user.name}` : `Grant access to ${user.name}`}
                  onClick={() => void setAccess(user.id, !allowed)}>
                  {allowed ? 'Revoke access' : 'Grant access'}
                </button>
              </li>
            )
          })}
        </ul>
      </dialog>
    </>
  )
}

function normalizedTitle(title: string): string {
  return title.trim() || 'Untitled document'
}

export default function DocumentEditor({ document, session }: { document: DocumentDetail; session: SessionResponse }) {
  const canEdit = document.role === 'owner'
  const [title, setTitle] = useState(document.title)
  const [status, setStatus] = useState(initialSaveState)
  const [downloadError, setDownloadError] = useState('')
  const [exportError, setExportError] = useState('')
  const [previewContent, setPreviewContent] = useState<RichText | null>(null)
  const [focus, setFocus] = useState(false)
  const [zoom, setZoom] = useState<EditorZoom>('fit')
  const draft = useRef<Draft>({ title: document.title, content: document.content })
  const autosave = useRef<ReturnType<typeof createAutosave> | null>(null)
  const leaveDialog = useRef<HTMLDialogElement>(null)
  const leaving = useRef(false)
  const apiPath = `/api${documentPath(document.id)}`
  const canRetry = status.phase === 'failed' && status.failure !== 'conflict'
  const canSave = status.phase === 'pending' || canRetry

  function updateDraft(next: Partial<Draft>) {
    draft.current = { ...draft.current, ...next }
    autosave.current?.enqueue(draft.current)
  }

  const editor = useEditor({
    extensions: editorExtensions(),
    content: document.content,
    editable: canEdit,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        'aria-label': 'Document content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-readonly': String(!canEdit),
        'data-placeholder': canEdit ? 'Start writing…' : '',
      },
    },
    onUpdate: ({ editor: activeEditor }) => {
      if (!canEdit) return
      const content = activeEditor.getJSON() as RichText
      updateDraft({ content })
      setPreviewContent((visible) => visible ? content : null)
    },
  })

  useEffect(() => {
    if (!canEdit) return

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (leaving.current) return
      event.preventDefault()
      event.returnValue = true
    }

    const save = createAutosave(
      document.revision,
      (snapshot) => request<SaveAcknowledgement>(apiPath, {
        ...jsonRequest('PATCH', snapshot), signal: AbortSignal.timeout(20_000),
      }),
      (state) => {
        setStatus((current) => current.phase === state.phase && current.failures === state.failures &&
          current.error === state.error && current.failure === state.failure
          ? current : state)
        if (state.phase === 'saved') {
          window.removeEventListener('beforeunload', warnBeforeLeaving)
        } else {
          window.addEventListener('beforeunload', warnBeforeLeaving)
        }
      },
      (failure) => {
        const message = errorMessage(failure)
        if (!(failure instanceof ApiRequestError) || failure.status >= 500 || failure.status === 408 || failure.status === 429) {
          return { message, kind: 'transient' }
        }
        if (failure.status === 409) return { message, kind: 'conflict' }
        return { message, kind: failure.status === 400 ? 'validation' : 'blocked' }
      },
    )
    autosave.current = save

    function retryOnReconnect() {
      void save.saveNow()
    }

    function handleSaveShortcut(event: KeyboardEvent) {
      if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      void save.saveNow()
    }
    window.addEventListener('online', retryOnReconnect)
    window.addEventListener('keydown', handleSaveShortcut)
    return () => {
      window.removeEventListener('online', retryOnReconnect)
      window.removeEventListener('keydown', handleSaveShortcut)
      window.removeEventListener('beforeunload', warnBeforeLeaving)
      save.dispose()
      autosave.current = null
    }
  }, [apiPath, canEdit, document.revision])

  function goToDocuments(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !autosave.current?.isDirty()) return
    event.preventDefault()
    leaveDialog.current?.showModal()
  }

  function leaveWithoutSaving() {
    leaving.current = true
    autosave.current?.dispose()
    window.location.assign('/')
  }

  function saveCurrentDraft() {
    void autosave.current?.saveNow()
  }

  function download() {
    setDownloadError('')
    try {
      downloadDraft(draft.current)
    } catch {
      setDownloadError('Could not download the draft. Keep this page open and try again.')
    }
  }

  function exportMarkdown() {
    setExportError('')
    try {
      downloadMarkdown(draft.current)
    } catch {
      setExportError('Could not export Markdown. Please try again.')
    }
  }

  return (
    <div className="wd-shell" data-focus-view={focus}>
      <header className="wd-topbar" hidden={focus}>
        <div className="wd-editor-topbar">
          <a className="wd-back" href="/" onClick={goToDocuments}>← Documents</a>
          <div className="wd-editor-actions">
            <button type="button" className="wd-button" onClick={exportMarkdown}>Export to Markdown</button>
            {!previewContent && (
              <button type="button" className="wd-button" onClick={() => setPreviewContent(draft.current.content)}>Export PDF</button>
            )}
            {canEdit ? <ShareControl document={document} session={session} /> : <span className="wd-viewer-label">View only</span>}
          </div>
        </div>
      </header>
      <main className="wd-editor-main">
        <div className="wd-editor-heading">
          {canEdit ? (
            <>
              <input className="wd-title-input" aria-label="Document title" value={title} placeholder="Untitled document"
                maxLength={maxTitleLength} onChange={(event) => {
                  const next = event.target.value
                  setTitle(next)
                  const normalized = normalizedTitle(next)
                  if (normalized !== draft.current.title) updateDraft({ title: normalized })
                }} onBlur={() => setTitle(draft.current.title)} />
              <div className="wd-save-controls" aria-label="Save controls">
                <div className="wd-status" aria-live="polite" aria-atomic="true">
                  <button type="button" className={canRetry ? 'wd-save-button wd-save-failed' : 'wd-save-button'}
                    aria-disabled={!canSave} tabIndex={canSave ? 0 : -1}
                    aria-describedby={status.phase === 'failed' ? 'wd-save-error' : undefined}
                    onMouseDown={(event) => event.preventDefault()} onClick={() => {
                      if (canSave) saveCurrentDraft()
                    }}>
                    {status.phase === 'saved' && 'Saved'}
                    {status.phase === 'saving' && 'Saving…'}
                    {status.phase === 'pending' && 'Save now'}
                    {status.phase === 'failed' && (canRetry ? '! Unsaved · Retry' : 'Unsaved')}
                  </button>
                </div>
                {status.phase === 'failed' && (status.failure !== 'transient' || status.failures >= 2) &&
                  <button type="button" className="wd-save-button" onClick={download}>Download draft</button>}
              </div>
            </>
          ) : <h1>{document.title}</h1>}
        </div>
        {status.phase === 'failed' && <p className="wd-error" id="wd-save-error" role="alert">{status.error}</p>}
        {downloadError && <p className="wd-error" role="alert">{downloadError}</p>}
        {exportError && <p className="wd-error" role="alert">{exportError}</p>}
        {editor && (
          <>
            <PageControls pages={previewContent !== null} focus={focus} zoom={zoom}
              onView={(pages) => setPreviewContent(pages ? draft.current.content : null)}
              onFocus={() => setFocus((current) => !current)} onZoom={setZoom} />
            <div className="wd-paper" hidden={previewContent !== null}>
              {canEdit && !focus && <RichToolbar editor={editor} />}
              <div className="wd-editor-canvas">
                <EditorContent editor={editor} className="wd-editor-content" style={{ zoom: zoom === 'fit' ? 1 : zoom / 100 }} />
              </div>
            </div>
            {previewContent && <PagePreview content={previewContent} title={title} zoom={zoom} />}
          </>
        )}
      </main>
      <dialog ref={leaveDialog} className="wd-dialog" aria-labelledby="wd-leave-title" aria-describedby="wd-leave-description">
        <h2 id="wd-leave-title">{status.phase === 'saved' ? 'Changes saved' : 'Leave with unsaved changes?'}</h2>
        <p id="wd-leave-description">{status.phase === 'saved'
          ? 'The latest changes have been saved.'
          : 'If you leave now, you may lose edits that have not saved yet.'}</p>
        {downloadError && <p className="wd-error" role="alert">{downloadError}</p>}
        <div className="wd-dialog-actions">
          <button type="button" className="wd-button" onClick={() => leaveDialog.current?.close()}>Keep editing</button>
          {status.failures > 0 && <button type="button" className="wd-button" onClick={download}>Download draft</button>}
          <button type="button" className="wd-button wd-button-primary" onClick={leaveWithoutSaving}>
            {status.phase === 'saved' ? 'Leave' : 'Leave without saving'}
          </button>
        </div>
      </dialog>
    </div>
  )
}
