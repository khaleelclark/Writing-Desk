import { Extension, getSchema, Node } from '@tiptap/core'
import Link from '@tiptap/extension-link'
import { Table, TableKit } from '@tiptap/extension-table'
import { findTable, TableMap } from '@tiptap/pm/tables'
import { TextAlign } from '@tiptap/extension-text-align'
import { BackgroundColor, Color, FontFamily, FontSize, LineHeight, TextStyle } from '@tiptap/extension-text-style'
import StarterKit from '@tiptap/starter-kit'
import { maxContentBytes, maxTableColumns, maxTableRows, maxTitleLength, type Draft, type RichText } from './contracts'
import { isPageFormat, isPageMargins } from './page-layout'
import { fontChoices, fontSizes, isLinkHref, lineHeights } from './rich-formatting'

const PageLayout = Extension.create({
  name: 'pageLayout',
  addGlobalAttributes() {
    return [{
      types: ['doc'],
      attributes: {
        pageFormat: { default: 'letter', rendered: false },
        pageMargins: { default: 'normal', rendered: false },
      },
    }]
  },
})

const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'div[data-page-break="true"]' }],
  renderHTML: () => ['div', { 'data-page-break': 'true' }],
})

const SafeLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      target: { default: '_blank', parseHTML: () => '_blank' },
      rel: { default: 'noopener noreferrer', parseHTML: () => 'noopener noreferrer' },
      class: { default: null, parseHTML: () => null },
      title: { default: null, parseHTML: (element: HTMLElement) => {
        const title = element.getAttribute('title')
        return isStorableText(title) && title.length <= 1000 ? title : null
      } },
    }
  },
})

const BoundedTable = Table.extend({
  addCommands() {
    const commands = this.parent?.()
    return {
      ...commands,
      addRowAfter: () => (props) => {
        const table = findTable(props.tr.selection.$from)?.node
        return Boolean(table && table.childCount < maxTableRows && commands?.addRowAfter?.()(props))
      },
      addColumnAfter: () => (props) => {
        const table = findTable(props.tr.selection.$from)?.node
        return Boolean(table && TableMap.get(table).width < maxTableColumns && commands?.addColumnAfter?.()(props))
      },
    }
  },
})

const styleValues = {
  fontFamily: (value: unknown) => fontChoices.some(font => font.value === value),
  fontSize: (value: unknown) => fontSizes.some(size => `${size}pt` === value),
  color: isColor,
  backgroundColor: isColor,
  lineHeight: (value: unknown) => lineHeights.some(height => height === value),
}

function restrictPastedStyle<Options>(
  extension: Extension<Options>,
  name: keyof typeof styleValues,
) {
  return extension.extend({
    addGlobalAttributes() {
      return (this.parent?.() ?? []).map(group => {
        const attribute = group.attributes[name]
        if (!attribute) return group
        return {
          ...group,
          attributes: {
            ...group.attributes,
            [name]: {
              ...attribute,
              parseHTML: (element: HTMLElement) => {
                const value = attribute.parseHTML?.(element)
                // Keep foreign clipboard formatting from creating an unsaveable draft.
                return styleValues[name](value) ? value : null
              },
            },
          },
        }
      })
    },
  })
}

export function editorExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: false,
      code: false,
      codeBlock: false,
      blockquote: false,
      horizontalRule: false,
      trailingNode: false,
    }),
    SafeLink.configure({
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      isAllowedUri: isLinkHref,
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
    }),
    TextStyle,
    restrictPastedStyle(FontFamily, 'fontFamily'),
    restrictPastedStyle(FontSize, 'fontSize'),
    restrictPastedStyle(Color, 'color'),
    restrictPastedStyle(BackgroundColor, 'backgroundColor'),
    restrictPastedStyle(LineHeight, 'lineHeight'),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    BoundedTable.configure({ resizable: true }),
    TableKit.configure({ table: false }),
    PageLayout,
    PageBreak,
  ]
}

const schema = getSchema(editorExtensions())

function isStorableText(value: unknown): value is string {
  return typeof value === 'string' && value.isWellFormed() && !value.includes('\u0000')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isColor(value: unknown): boolean {
  if (typeof value !== 'string') return false
  if (/^#[0-9a-f]{6}$/i.test(value)) return true
  const rgb = value.match(/^rgb\((\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\)$/i)
  return Boolean(rgb && rgb.slice(1).every(channel => Number(channel) <= 255))
}

function validateMark(mark: NonNullable<RichText['marks']>[number]) {
  if (!mark || typeof mark.type !== 'string' || !Object.hasOwn(schema.marks, mark.type)) return false
  const { attrs } = mark
  if (attrs !== undefined && !isRecord(attrs)) return false
  if (mark.type === 'link') {
    return Boolean(attrs && isLinkHref(attrs.href) &&
      (attrs.target == null || attrs.target === '_blank' || attrs.target === '_self') &&
      (attrs.rel == null || ['noopener noreferrer', 'noopener noreferrer nofollow'].includes(String(attrs.rel))) &&
      attrs.class == null && (attrs.title == null || (isStorableText(attrs.title) && attrs.title.length <= 1000)))
  }
  if (mark.type !== 'textStyle' || !attrs) return true
  return (Object.keys(styleValues) as (keyof typeof styleValues)[])
    .every(name => attrs[name] == null || styleValues[name](attrs[name]))
}

function validateNodes(value: unknown, depth = 0): void {
  if (!isRecord(value) || depth > 64) throw new Error('Invalid document structure.')
  const { type, attrs, content, marks, text } = value as RichText
  if (typeof type !== 'string' || !Object.hasOwn(schema.nodes, type)) {
    throw new Error('Unsupported document structure.')
  }

  if (type === 'text' && (!isStorableText(text) || !text)) throw new Error('Invalid text node.')
  if (type !== 'text' && text !== undefined) throw new Error('Invalid text node.')
  if (attrs !== undefined && !isRecord(attrs)) throw new Error('Invalid document formatting.')

  if (type === 'doc' &&
    (depth !== 0 || (attrs?.pageFormat !== undefined && !isPageFormat(attrs.pageFormat)) ||
      (attrs?.pageMargins !== undefined && !isPageMargins(attrs.pageMargins)))) {
    throw new Error('Invalid page layout.')
  }
  if (type === 'pageBreak' && depth !== 1) {
    throw new Error('Insert page breaks between document blocks.')
  }
  if (type === 'heading' && attrs?.level !== undefined && ![1, 2, 3].some(level => level === attrs.level)) {
    throw new Error('Unsupported heading level.')
  }
  if (attrs?.textAlign != null && !['left', 'center', 'right', 'justify'].some(align => align === attrs.textAlign)) {
    throw new Error('Invalid paragraph alignment.')
  }
  if (type === 'orderedList' && attrs?.start !== undefined &&
    (typeof attrs.start !== 'number' || !Number.isSafeInteger(attrs.start))) {
    throw new Error('Invalid numbered list.')
  }
  if (type === 'orderedList' && attrs?.type != null &&
    !['1', 'a', 'A', 'i', 'I'].some(value => value === attrs.type)) {
    throw new Error('Invalid numbered list.')
  }
  if ((type === 'tableCell' || type === 'tableHeader') && attrs) {
    const { colspan, rowspan, colwidth } = attrs
    const isBoundedInteger = (value: unknown, max: number) =>
      typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= max
    if ((colspan != null && !isBoundedInteger(colspan, maxTableColumns)) ||
      (rowspan != null && !isBoundedInteger(rowspan, maxTableRows)) ||
      (colwidth != null && (!Array.isArray(colwidth) || colwidth.length > maxTableColumns ||
        !colwidth.every(width => width === 0 || isBoundedInteger(width, 4000))))) {
      throw new Error('Invalid table dimensions.')
    }
  }
  if (marks !== undefined && (!Array.isArray(marks) || !marks.every(validateMark))) {
    throw new Error('Unsupported text formatting.')
  }
  if (content !== undefined) {
    if (!Array.isArray(content)) throw new Error('Invalid document structure.')
    if ((type === 'table' && content.length > maxTableRows) || (type === 'tableRow' && content.length > maxTableColumns)) {
      throw new Error(`Tables support up to ${maxTableRows} rows and ${maxTableColumns} columns.`)
    }
    for (const child of content) validateNodes(child, depth + 1)
  }
}

export function validateDraft(value: unknown): Draft {
  if (!isRecord(value)) throw new Error('Enter a title and document content.')
  const { title, content } = value as Partial<Draft>
  if (!isStorableText(title) || !title.trim() || title.length > maxTitleLength) {
    throw new Error(`Use a title between 1 and ${maxTitleLength} characters.`)
  }
  if (!content || content.type !== 'doc') throw new Error('Invalid document structure.')
  if (new TextEncoder().encode(JSON.stringify(content)).length > maxContentBytes) {
    throw new Error('Document content is too large.')
  }

  validateNodes(content)
  const document = schema.nodeFromJSON(content)
  document.check()
  document.descendants(node => {
    if (node.type.name === 'table' && TableMap.get(node).width > maxTableColumns) {
      throw new Error(`Tables support up to ${maxTableColumns} columns.`)
    }
  })
  return { title, content: document.toJSON() }
}
