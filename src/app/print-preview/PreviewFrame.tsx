'use client'

import { useEffect, useRef } from 'react'
import { createPrintDocument, documentPrintStyles, printPageRule } from '@/components/import-export/print-document'
import './preview-frame.css'

export default function PreviewFrame() {
  const targetRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const target = targetRef.current
    if (window.parent === window || !target) return

    let active = true
    let started = false
    let zoom: number | 'fit' = 'fit'
    const origin = location.origin

    function updateZoom() {
      const page = target?.querySelector<HTMLElement>('.pagedjs_page')
      if (!page?.offsetWidth) return
      const available = document.documentElement.clientWidth - 32
      const scale = zoom === 'fit' ? Math.min(1, available / page.offsetWidth) : zoom / 100
      target?.style.setProperty('--preview-zoom', String(Math.max(.1, scale)))
    }

    async function receive(event: MessageEvent) {
      if (event.origin !== origin || event.source !== window.parent || !target) return
      const message = event.data
      if (message?.type === 'preview-zoom') {
        zoom = message.zoom
        updateZoom()
        return
      }
      if (message?.type !== 'preview-draft' || started) return
      started = true
      zoom = message.zoom

      try {
        // The browser bundle includes the event-emitter shims its source entry misses under Turbopack.
        const { Previewer } = await import('../../../node_modules/pagedjs/dist/paged.esm.js')
        if (!active) return
        const fragment = document.createDocumentFragment()
        fragment.append(createPrintDocument(document, message))
        const rules = `${printPageRule(message.content)}\n${documentPrintStyles}`
        await new Previewer().preview(fragment, [{ [location.href]: rules }], target)
        if (!active) return
        const count = target.querySelectorAll('.pagedjs_page').length
        if (!count) throw new Error('No pages were rendered.')
        document.title = message.title.trim() || 'Untitled document'
        updateZoom()
        target.dataset.rendered = 'true'
        window.parent.postMessage({ type: 'preview-rendered', count }, origin)
      } catch (error) {
        console.error('Could not paginate draft.', error)
        if (active) window.parent.postMessage({ type: 'preview-failed' }, origin)
      }
    }

    const resize = new ResizeObserver(updateZoom)
    resize.observe(document.documentElement)
    window.addEventListener('message', receive)
    window.parent.postMessage({ type: 'preview-ready' }, origin)
    return () => {
      active = false
      resize.disconnect()
      window.removeEventListener('message', receive)
    }
  }, [])

  return (
    <div
      ref={targetRef}
      className="print-preview-host"
      onClick={event => {
        if ((event.target as Element).closest('a')) event.preventDefault()
      }}
    />
  )
}
