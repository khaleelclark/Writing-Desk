import { useEditorState, type Editor } from '@tiptap/react'
import { createTable } from '@tiptap/extension-table'
import { TextSelection } from '@tiptap/pm/state'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { fontChoices, fontSizes, lineHeights, normalizeLink } from '@/lib/rich-formatting'

function ToolButton({ label, children, active, disabled, onClick }: {
  label: string
  children: ReactNode
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={active} disabled={disabled}
      onMouseDown={(event) => event.preventDefault()} onClick={onClick}>
      <span aria-hidden="true">{children}</span>
    </button>
  )
}

function LinkControl({ editor, active }: { editor: Editor; active: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  function open() {
    setUrl(editor.getAttributes('link').href ?? '')
    setError('')
    dialog.current?.showModal()
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const href = normalizeLink(url.trim())
    if (!href) {
      setError('Enter a valid http, https, or mailto URL.')
      return
    }

    dialog.current?.close()
    const chain = editor.chain().focus()
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href } }] }).run()
    } else {
      if (editor.state.selection.empty) chain.extendMarkRange('link')
      chain.setLink({ href }).run()
    }
  }

  return (
    <>
      <ToolButton label="Link" active={active} onClick={open}>Link</ToolButton>
      <dialog ref={dialog} className="wd-dialog" aria-labelledby="wd-link-title">
        <form onSubmit={apply}>
          <h2 id="wd-link-title">Edit link</h2>
          <label className="wd-link-field">
            Link URL
            <input value={url} inputMode="url" autoComplete="url" onChange={(event) => setUrl(event.target.value)} />
          </label>
          {error && <p role="alert" className="wd-error">{error}</p>}
          <div className="wd-dialog-actions">
            {active && <button type="button" className="wd-button" onClick={() => {
              dialog.current?.close()
              editor.chain().focus().extendMarkRange('link').unsetLink().run()
            }}>Remove link</button>}
            <button type="button" className="wd-button" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" className="wd-button wd-button-primary">Apply link</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

function colorValue(value: unknown, fallback: string) {
  if (typeof value !== 'string') return fallback
  if (/^#[0-9a-f]{6}$/i.test(value)) return value
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(value)
  return rgb ? `#${rgb.slice(1).map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}` : fallback
}

export default function RichToolbar({ editor }: { editor: Editor }) {
  const [moreFormatting, setMoreFormatting] = useState(false)
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      undo: editor.can().undo(),
      redo: editor.can().redo(),
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      strike: editor.isActive('strike'),
      link: editor.isActive('link'),
      heading: editor.getAttributes('heading').level,
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      table: editor.isActive('table'),
      addRow: editor.can().addRowAfter(),
      addColumn: editor.can().addColumnAfter(),
      insertTable: editor.can().insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
      alignment: editor.getAttributes('heading').textAlign ?? editor.getAttributes('paragraph').textAlign ?? '',
      textStyle: editor.getAttributes('textStyle'),
    }),
  })

  const { textStyle } = state

  function insertTable() {
    editor.chain().focus(null, { scrollIntoView: false }).command(({ tr }) => {
      const offset = tr.selection.from + 1
      tr.replaceSelectionWith(createTable(editor.schema, 3, 3, true))
      tr.setSelection(TextSelection.near(tr.doc.resolve(offset)))
      return true
    }).run()
  }

  function setSpacing(value: string) {
    const { selection } = editor.state
    const { $from } = selection
    const activeParagraph = selection.empty && $from.parent.isTextblock && $from.parent.content.size > 0
    const chain = editor.chain().focus()
    if (activeParagraph) chain.setTextSelection({ from: $from.start(), to: $from.end() })
    if (value) chain.setLineHeight(value)
    else chain.unsetLineHeight()
    if (activeParagraph) chain.setTextSelection(selection.from)
    chain.run()
  }

  return (
    <div className="wd-rich-toolbar" role="group" aria-label="Text formatting" data-more-formatting={moreFormatting}>
      <div className="wd-rich-row">
        <div className="wd-tool-group" role="group" aria-label="Editing history">
          <ToolButton label="Undo" disabled={!state.undo} onClick={() => editor.chain().focus().undo().run()}>↶</ToolButton>
          <ToolButton label="Redo" disabled={!state.redo} onClick={() => editor.chain().focus().redo().run()}>↷</ToolButton>
        </div>
        <button type="button" className="wd-button wd-more-formatting"
          aria-expanded={moreFormatting} aria-controls="wd-extra-tools wd-type-tools"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setMoreFormatting((open) => !open)}>More formatting</button>
        <div className="wd-tool-group wd-basic-tools" role="group" aria-label="Basic formatting">
          <ToolButton label="Bold" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}><b>B</b></ToolButton>
          <ToolButton label="Italic" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><i>I</i></ToolButton>
          <ToolButton label="Underline" active={state.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}><u>U</u></ToolButton>
          {([1, 2, 3] as const).map((level) => (
            <ToolButton key={level} label={`Heading ${level}`} active={state.heading === level}
              onClick={() => editor.chain().focus().toggleHeading({ level }).run()}>H{level}</ToolButton>
          ))}
          <ToolButton label="Bulleted list" active={state.bulletList} onClick={() => editor.chain().focus().toggleBulletList().run()}>•≡</ToolButton>
          <ToolButton label="Numbered list" active={state.orderedList} onClick={() => editor.chain().focus().toggleOrderedList().run()}>1.≡</ToolButton>
        </div>
        <div className="wd-tool-group wd-extra-tools" id="wd-extra-tools" role="group" aria-label="Links and tables">
          <ToolButton label="Strikethrough" active={state.strike} onClick={() => editor.chain().focus().toggleStrike().run()}><s>S</s></ToolButton>
          <LinkControl editor={editor} active={state.link} />
          <ToolButton label="Insert table" disabled={state.table || !state.insertTable}
            onClick={insertTable}>Table</ToolButton>
        </div>
      </div>
      <div className="wd-rich-row wd-type-tools" id="wd-type-tools">
        <label>Font family
          <select aria-label="Font family" value={textStyle.fontFamily ?? ''} onChange={(event) => {
            const chain = editor.chain().focus()
            const value = event.target.value
            if (value) chain.setFontFamily(value).run()
            else chain.unsetFontFamily().run()
          }}>
            <option value="">Default font</option>
            {fontChoices.map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Font size
          <select aria-label="Font size" value={textStyle.fontSize ?? ''} onChange={(event) => {
            const chain = editor.chain().focus()
            const value = event.target.value
            if (value) chain.setFontSize(value).run()
            else chain.unsetFontSize().run()
          }}>
            <option value="">Default size</option>
            {fontSizes.map((size) => <option key={size} value={`${size}pt`}>{size} pt</option>)}
          </select>
        </label>
        <label>Alignment
          <select aria-label="Alignment" value={state.alignment || 'left'} onChange={(event) => editor.chain().focus().setTextAlign(event.target.value).run()}>
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
            <option value="justify">Justified</option>
          </select>
        </label>
        <label>Line spacing
          <select aria-label="Line spacing" value={textStyle.lineHeight ?? ''} onChange={(event) => setSpacing(event.target.value)}>
            <option value="">Default</option>
            {lineHeights.map((height) => <option key={height}>{height}</option>)}
          </select>
        </label>
        <div className="wd-color-tools">
          <label>Text color
            <input type="color" value={colorValue(textStyle.color, '#192922')}
              onChange={(event) => editor.commands.setColor(event.target.value)} />
          </label>
          <label>Highlight color
            <input type="color" value={colorValue(textStyle.backgroundColor, '#fff1a8')}
              onChange={(event) => editor.commands.setBackgroundColor(event.target.value)} />
          </label>
          <ToolButton label="Clear text and highlight colors" disabled={!textStyle.color && !textStyle.backgroundColor}
            onClick={() => editor.chain().focus().unsetColor().unsetBackgroundColor().run()}>Clear</ToolButton>
        </div>
      </div>
      {state.table && (
        <div className="wd-tool-group wd-table-tools" role="group" aria-label="Table editing">
          <ToolButton label="Add row" disabled={!state.addRow} onClick={() => editor.chain().focus().addRowAfter().run()}>Add row</ToolButton>
          <ToolButton label="Delete row" onClick={() => editor.chain().focus().deleteRow().run()}>Delete row</ToolButton>
          <ToolButton label="Add column" disabled={!state.addColumn} onClick={() => editor.chain().focus().addColumnAfter().run()}>Add column</ToolButton>
          <ToolButton label="Delete column" onClick={() => editor.chain().focus().deleteColumn().run()}>Delete column</ToolButton>
          <ToolButton label="Delete table" onClick={() => editor.chain().focus().deleteTable().run()}>Delete table</ToolButton>
        </div>
      )}
    </div>
  )
}
