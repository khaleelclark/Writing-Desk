export type EditorZoom = number | 'fit'

export default function PageControls({ pages, focus, zoom, onView, onFocus, onZoom }: {
  pages: boolean
  focus: boolean
  zoom: EditorZoom
  onView: (pages: boolean) => void
  onFocus: () => void
  onZoom: (zoom: EditorZoom) => void
}) {
  return (
    <section className="wd-view-controls" aria-label="Document view">
      <div className="wd-view-row">
        <div className="wd-view-switch" role="group" aria-label="View mode">
          <button type="button" className="wd-button" aria-pressed={!pages} onClick={() => onView(false)}>Continuous view</button>
          <button type="button" className="wd-button" aria-pressed={pages} onClick={() => onView(true)}>Pages view</button>
        </div>
        <label className="wd-view-field">Zoom
          <select aria-label="Zoom" value={zoom} onChange={(event) => onZoom(event.target.value === 'fit' ? 'fit' : Number(event.target.value))}>
            <option value="fit">Fit width</option>
            {[75, 100, 125, 150].map((percentage) => <option key={percentage} value={percentage}>{percentage}%</option>)}
          </select>
        </label>
        <button type="button" className="wd-button wd-focus-control" onClick={onFocus}>
          {focus ? 'Exit focus view' : 'Focus view'}
        </button>
      </div>
    </section>
  )
}
