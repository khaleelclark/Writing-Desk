import { generateJSON } from '@tiptap/html/server'
import mammoth from 'mammoth'
import MarkdownIt from 'markdown-it'
import { maxContentBytes, maxTitleLength, type Draft, type RichText } from '@/lib/contracts'
import { editorExtensions, validateDraft } from '@/lib/editor-schema'
import { checkWordArchive, ExpandedWordSizeError } from './word-archive'

export const maxImportFileBytes = 2_000_000

export class ImportError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

const markdown = new MarkdownIt({ html: false })
const skipImage = mammoth.images.imgElement(async () => ({ src: '' }))

function readText(bytes: ArrayBuffer) {
  const prefix = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2))
  let encoding = 'utf-8'
  if (prefix[0] === 0xff && prefix[1] === 0xfe) encoding = 'utf-16le'
  if (prefix[0] === 0xfe && prefix[1] === 0xff) encoding = 'utf-16be'

  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
    if (/[\x00-\x08\x0b-\x0c\x0e-\x1f]/.test(text)) throw new Error()
    return text
  } catch {
    throw new ImportError('Use a valid UTF-8 or UTF-16 text file.')
  }
}

function plainTextToHtml(text: string) {
  return text.replace(/\r\n?/g, '\n').split('\n\n')
    .map(paragraph => `<p>${markdown.utils.escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`)
    .join('')
}

async function wordToHtml(bytes: ArrayBuffer) {
  try {
    const buffer = Buffer.from(bytes)
    checkWordArchive(buffer)
    const result = await mammoth.convertToHtml({ buffer }, {
      styleMap: ['u => u'],
      includeEmbeddedStyleMap: false,
      externalFileAccess: false,
      ignoreEmptyParagraphs: false,
      convertImage: skipImage,
    })
    if (result.messages.some(message => message.type === 'error')) throw new Error()
    return result.value
  } catch (error) {
    if (error instanceof ExpandedWordSizeError) {
      throw new ImportError('This Word file expands to more than the import limit.', 413)
    }
    throw new ImportError('Could not read this Word file. Choose a valid .docx file.')
  }
}

function hasText(node: RichText): boolean {
  return Boolean(node.text?.trim()) || (node.content?.some(hasText) ?? false)
}

export async function convertImport(file: File): Promise<Draft> {
  const extension = file.name.match(/\.(txt|md|docx)$/i)?.[1]?.toLowerCase()
  if (!extension) throw new ImportError('Choose a .txt, .md, or .docx file.', 415)
  if (!file.size) throw new ImportError('This file is empty.')
  if (file.size > maxImportFileBytes) throw new ImportError('Choose a file of 2 MB or less.', 413)

  const title = file.name.slice(0, -(extension.length + 1)).trim().slice(0, maxTitleLength)
    .replace(/[\uD800-\uDBFF]$/, '').trimEnd()
  if (!title) throw new ImportError('Give the file a name before importing it.')

  const bytes = await file.arrayBuffer()
  let html: string
  if (extension === 'docx') {
    html = await wordToHtml(bytes)
  } else {
    const text = readText(bytes)
    html = extension === 'md' ? markdown.render(text) : plainTextToHtml(text)
  }

  if (Buffer.byteLength(html) > maxContentBytes * 8) {
    throw new ImportError('The converted document is too large to import.', 413)
  }

  let draft: Draft
  try {
    const content = generateJSON(html, editorExtensions(), extension === 'txt' ? {
      preserveWhitespace: 'full',
    } : undefined)
    draft = validateDraft({ title, content })
  } catch {
    throw new ImportError('The converted document is too large or has an unsupported structure.', 422)
  }
  if (!hasText(draft.content)) throw new ImportError('This file contains no text to import.', 422)
  return draft
}
