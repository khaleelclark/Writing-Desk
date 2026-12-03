import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { convertImport } from './convert'

test('preserves plain text literally and keeps its line breaks', async () => {
  const draft = await convertImport(new File(['  > one\r\n<b>two</b>\r\n\r\nthree'], 'First draft.TXT'))

  assert.equal(draft.title, 'First draft')
  assert.deepEqual(draft.content.content?.map(({ type, content }) => ({ type, content })), [
    { type: 'paragraph', content: [
      { type: 'text', text: '  > one' },
      { type: 'hardBreak' },
      { type: 'text', text: '<b>two</b>' },
    ] },
    { type: 'paragraph', content: [{ type: 'text', text: 'three' }] },
  ])
})

test('preserves Markdown headings, marks, and list types', async () => {
  const file = new File([
    '## Notes\n\n**Bold** and *italic*\n\n- Bullet\n\n3. Numbered',
  ], 'Notes.md')
  const { content } = await convertImport(file)

  assert.deepEqual(content.content?.map(node => node.type), ['heading', 'paragraph', 'bulletList', 'orderedList'])
  assert.deepEqual(content.content?.[1].content?.flatMap(node => node.marks ?? []), [
    { type: 'bold' },
    { type: 'italic' },
  ])
  assert.equal(content.content?.[3].attrs?.start, 3)
})

test('preserves Markdown tables and safe links as editable content', async () => {
  const file = new File([
    '| Resource |\n| --- |\n| [Example](https://example.com) |',
  ], 'References.md')
  const { content } = await convertImport(file)

  const table = content.content?.[0]
  assert.equal(table?.type, 'table')
  assert.equal(table.content?.[0].content?.[0].type, 'tableHeader')
  const link = table.content?.[1].content?.[0].content?.[0].content?.[0].marks?.[0]
  assert.equal(link?.type, 'link')
  assert.equal(link.attrs?.href, 'https://example.com')
})

test('preserves Word underline as an editable mark', async () => {
  const bytes = await readFile('tests/fixtures/word.docx')
  const { content } = await convertImport(new File([new Uint8Array(bytes)], 'Word notes.docx'))
  const textNodes = content.content?.flatMap(node => node.content ?? [])
  assert.deepEqual(textNodes?.find(node => node.text === 'Word underline.')?.marks, [{ type: 'underline' }])
})

test('rejects unsupported, unreadable, and oversized content', async () => {
  await assert.rejects(convertImport(new File(['Text'], 'file.csv')), /Choose a .txt, .md, or .docx/)
  await assert.rejects(convertImport(new File(['broken zip'], 'file.docx')), /valid .docx/)
  await assert.rejects(convertImport(new File([new Uint8Array([0, 1])], 'file.txt')), /valid UTF-8 or UTF-16/)
  await assert.rejects(convertImport(new File(['    '], 'file.txt')), /contains no text/)
  await assert.rejects(convertImport(new File(['a'.repeat(1_000_000)], 'large.txt')), /converted document is too large/)
})

test('truncates the filename title at a complete character', async () => {
  const prefix = 'a'.repeat(159)
  const draft = await convertImport(new File(['Draft'], `${prefix}🌱.txt`))
  assert.equal(draft.title, prefix)
})

test('rejects a small Word upload whose archive expands past 12 MB', async () => {
  const bytes = await readFile(new URL('./fixtures/expanded-word.docx', import.meta.url))
  assert.ok(bytes.length < 2_000_000)
  await assert.rejects(
    convertImport(new File([new Uint8Array(bytes)], 'Large Word document.docx')),
    { status: 413, message: 'This Word file expands to more than the import limit.' },
  )
})
