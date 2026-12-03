'use client'

import { useEffect, useRef, useState } from 'react'
import type { RichText } from '@/lib/contracts'
import './page-preview.css'

export default function PagePreview({ content, title, zoom }: {
  content: RichText
  title: string
  zoom: number | 'fit'
}) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const zoomRef = useRef(zoom)
  const [status, setStatus] = useState('Paginating…')
  const [canPrint, setCanPrint] = useState(false)

  useEffect(() => {
    zoomRef.current = zoom
    frameRef.current?.contentWindow?.postMessage({ type: 'preview-zoom', zoom }, location.origin)
  }, [zoom])

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    setStatus('Paginating…')
    setCanPrint(false)
    const timeout = window.setTimeout(() => setStatus('The page preview could not load.'), 30_000)

    function receive(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== frame?.contentWindow) return
      if (event.data?.type === 'preview-ready') {
        frame?.contentWindow?.postMessage({ type: 'preview-draft', content, title, zoom: zoomRef.current }, location.origin)
      }
      if (event.data?.type === 'preview-rendered') {
        window.clearTimeout(timeout)
        const count = event.data.count
        setStatus(`${count} ${count === 1 ? 'page' : 'pages'}`)
        setCanPrint(true)
      }
      if (event.data?.type === 'preview-failed') {
        window.clearTimeout(timeout)
        setStatus('The page preview could not load.')
      }
    }

    window.addEventListener('message', receive)
    frame.src = '/print-preview'
    return () => {
      window.removeEventListener('message', receive)
      window.clearTimeout(timeout)
    }
  }, [content, title])

  return (
    <section className="page-preview" aria-label="Pages">
      <div className="page-preview-actions">
        <p className="page-preview-status" role="status">{status}</p>
        <button type="button" className="wd-button wd-button-quiet" disabled={!canPrint}
          onClick={() => frameRef.current?.contentWindow?.print()}>
          Print / Save as PDF
        </button>
      </div>
      <iframe ref={frameRef} className="page-preview-frame" title="Paginated document preview" />
    </section>
  )
}
