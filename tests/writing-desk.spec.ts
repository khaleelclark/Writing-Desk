import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { maxTableColumns, maxTableRows, type SaveRequest } from '../src/lib/contracts'

const titleInput = (page: Page) => page.getByRole('textbox', { name: 'Document title' })
const body = (page: Page) => page.getByRole('textbox', { name: 'Document content' })
const saved = (page: Page) => page.getByText('Saved', { exact: true })
const documentsPath = /\/documents\/[^/]+$/

async function signIn(page: Page, account = 0) {
  await page.goto('/')
  const accounts = page.getByRole('button', { name: /^Sign in as / })
  await expect(accounts).toHaveCount(2)
  const option = accounts.nth(account)
  const name = (await option.innerText()).replace(/^Sign in as /, '')
  await option.click()
  await expect(page.getByRole('region', { name: 'My documents' })).toBeVisible()
  return name
}

async function createDocument(page: Page, title: string) {
  await page.getByRole('button', { name: 'New document' }).click()
  await expect(page).toHaveURL(documentsPath)
  await expect(body(page)).toBeEditable()
  await titleInput(page).fill(title)
}

test('offline edits remain editable and the newest draft persists after reconnect', async ({ page, context }) => {
  const title = `QA Offline ${Date.now()}`
  await signIn(page)
  await createDocument(page, title)
  await body(page).press('End')
  await page.keyboard.insertText('Before the outage')
  await expect(saved(page)).toBeVisible()

  await context.setOffline(true)
  try {
    await body(page).press('End')
    await page.keyboard.insertText(' and during the outage')
    const retry = page.getByRole('button', { name: /Unsaved.*Retry/ })
    await expect(retry).toBeVisible()

    await body(page).press('End')
    await page.getByRole('button', { name: 'Bold', exact: true }).click()
    await page.keyboard.insertText(' and the latest edit')
    await expect(body(page).locator('strong')).toContainText('and the latest edit')
    await page.getByRole('link', { name: /Documents/ }).click()
    const leave = page.getByRole('dialog', { name: 'Leave with unsaved changes?' })
    await expect(leave.getByRole('button', { name: 'Download draft' })).toBeVisible()
    await leave.getByRole('button', { name: 'Keep editing' }).click()
    await retry.click()
    const downloadButton = page.getByRole('button', { name: 'Download draft' })
    await expect(downloadButton).toBeVisible()
    const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()])
    expect(download.suggestedFilename()).toMatch(/\.html$/)
    const html = await readFile(await download.path(), 'utf8')
    expect(html).toContain('Before the outage and during the outage')
    expect(html).toMatch(/<strong>\s*and the latest edit<\/strong>/)
  } finally {
    await context.setOffline(false)
  }

  await expect(saved(page)).toBeVisible()
  await page.goto('/')
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await expect(body(page)).toHaveText('Before the outage and during the outage and the latest edit')
  await expect(body(page).locator('strong')).toContainText('and the latest edit')
})

test('a formatted document can be shared read-only, then denied on refresh and direct entry', async ({ page, browser, baseURL, storageState }) => {
  const title = `QA Sharing ${Date.now()}`
  const sentence = 'A sentence the reviewer can read.'
  await signIn(page)
  const viewerContext = await browser.newContext({ baseURL, storageState })
  try {
    const viewer = await viewerContext.newPage()
    const viewerName = await signIn(viewer, 1)
    await createDocument(page, title)
    await body(page).click()
    await page.getByRole('button', { name: 'Bold', exact: true }).click()
    await page.keyboard.insertText(sentence)
    await expect(body(page).locator('strong')).toHaveText(sentence)
    await expect(saved(page)).toBeVisible()
    const documentUrl = page.url()
    const apiUrl = new URL(`/api${new URL(documentUrl).pathname}`, documentUrl).href

    await page.reload()
    await expect(titleInput(page)).toHaveValue(title)
    await expect(body(page).locator('strong')).toHaveText(sentence)

    await page.getByRole('button', { name: 'Share', exact: true }).click()
    const sharing = page.getByRole('dialog', { name: 'Share document' })
    await expect(sharing.getByText(viewerName, { exact: true })).toBeVisible()
    const grant = sharing.getByRole('button', { name: `Grant access to ${viewerName}` })
    await grant.click()
    const revoke = sharing.getByRole('button', { name: `Revoke access from ${viewerName}` })
    await expect(revoke).toBeVisible()

    await viewer.reload()
    const shared = viewer.getByRole('region', { name: 'Shared with me' })
    await shared.getByRole('link', { name: new RegExp(title) }).click()
    await expect(viewer).toHaveURL(documentUrl)
    await expect(body(viewer).locator('strong')).toHaveText(sentence)
    await expect(body(viewer)).not.toBeEditable()
    const writeAttempt = await viewer.request.patch(apiUrl, {
      data: {
        title: 'Viewer cannot rename',
        editId: 'viewer-test',
        content: { type: 'doc', content: [{ type: 'paragraph' }] },
      },
    })
    expect(writeAttempt.status()).toBe(403)

    await revoke.click()
    await expect(grant).toBeVisible()
    await viewer.reload()
    await expect(viewer.getByRole('heading', { name: 'Document unavailable' })).toBeVisible()
    expect((await viewer.request.get(apiUrl)).status()).toBe(404)
    await viewer.goto('/')
    await expect(shared.getByRole('link', { name: new RegExp(title) })).toHaveCount(0)

    const direct = await viewerContext.newPage()
    await direct.goto(documentUrl)
    await expect(direct.getByRole('heading', { name: 'Document unavailable' })).toBeVisible()
    await expect(direct.getByText(sentence)).toHaveCount(0)
  } finally {
    await viewerContext.close()
  }
})

const imports = [
  {
    file: 'plain.txt',
    mimeType: 'text/plain',
    checks: [['p', 'First plain-text line.'], ['p', 'Second plain-text line.'], ['p', 'A separate paragraph.']],
  },
  {
    file: 'markdown.md',
    mimeType: 'text/markdown',
    checks: [
      ['h1', 'Markdown heading'],
      ['strong', 'bold phrase'],
      ['em', 'italic phrase'],
      ['ul li', 'Bulleted item'],
      ['ol li', 'Numbered item'],
    ],
  },
  {
    file: 'word.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    checks: [['p', 'Word paragraph.'], ['u', 'Word underline.']],
  },
]

for (const { file, mimeType, checks } of imports) {
  test(`imports ${file} with its supported structure`, async ({ page }) => {
    await signIn(page)
    const [stem, extension] = file.split('.')
    const title = `QA ${stem} ${Date.now()}`
    const buffer = await readFile(resolve('tests/fixtures', file))
    const chooseFile = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import document' }).click()
    await (await chooseFile).setFiles({ name: `${title}.${extension}`, mimeType, buffer })

    await expect(page).toHaveURL(documentsPath)
    await expect(titleInput(page)).toHaveValue(title)
    await expect(body(page)).toBeEditable()
    for (const [selector, text] of checks) {
      await expect(body(page).locator(selector).filter({ hasText: text })).toBeVisible()
    }
  })
}

test('unsupported files show an error without creating a document', async ({ page }) => {
  await signIn(page)
  const chooseFile = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import document' }).click()
  await (await chooseFile).setFiles({
    name: 'QA unsupported.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('value\n123'),
  })
  await expect(page.getByRole('alert').filter({ hasText: /\.txt.*\.md.*\.docx/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /QA unsupported/ })).toHaveCount(0)
})

test('an earlier acknowledgement cannot mark a newer edit as saved', async ({ page }) => {
  await signIn(page)
  const original = `QA Acknowledgement ${Date.now()}`
  const latest = `${original} latest`
  const firstResponse = Promise.withResolvers<void>()
  const latestResponse = Promise.withResolvers<void>()
  const firstCommitted = Promise.withResolvers<void>()
  const latestCommitted = Promise.withResolvers<void>()

  await page.route('**/api/documents/*', async (route) => {
    const request = route.request()
    if (request.method() !== 'PATCH') return route.continue()
    const response = await route.fetch()
    if (request.postDataJSON().title === original) {
      firstCommitted.resolve()
      await firstResponse.promise
    } else {
      latestCommitted.resolve()
      await latestResponse.promise
    }
    await route.fulfill({ response })
  })

  try {
    await createDocument(page, original)
    await page.getByRole('button', { name: 'Save now' }).click()
    await firstCommitted.promise
    await titleInput(page).fill(latest)
    firstResponse.resolve()
    await latestCommitted.promise
    await expect(page.getByText('Saving…', { exact: true })).toBeVisible()
    await expect(saved(page)).toHaveCount(0)
    latestResponse.resolve()
    await expect(saved(page)).toBeVisible()
    await page.reload()
    await expect(titleInput(page)).toHaveValue(latest)
  } finally {
    firstResponse.resolve()
    latestResponse.resolve()
  }
})

test('manual save and retry keep keyboard focus through each status', async ({ page }) => {
  await signIn(page)
  const showFailure = Promise.withResolvers<void>()
  const finishRetry = Promise.withResolvers<void>()
  let attempts = 0
  await page.route('**/api/documents/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue()
    attempts += 1
    if (attempts === 1) {
      await showFailure.promise
      return route.fulfill({ status: 503 })
    }
    await finishRetry.promise
    return route.continue()
  })

  try {
    await createDocument(page, `QA Keyboard Save ${Date.now()}`)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Save now' })).toBeFocused()
    await page.keyboard.press('Enter')
    const saving = page.getByRole('button', { name: 'Saving…' })
    await expect(saving).toBeFocused()
    await expect(saving).toBeDisabled()
    await page.keyboard.press('Enter')
    showFailure.resolve()
    await expect(page.getByRole('button', { name: /Unsaved.*Retry/ })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(saving).toBeFocused()
    finishRetry.resolve()
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Continuous view' })).toBeFocused()
    expect(attempts).toBe(2)
  } finally {
    showFailure.resolve()
    finishRetry.resolve()
  }
})

test('a stale tab keeps its draft without overwriting a confirmed save', async ({ page, context }) => {
  await signIn(page)
  const title = `QA Conflicting tabs ${Date.now()}`
  await createDocument(page, title)
  await expect(saved(page)).toBeVisible()

  const stale = await context.newPage()
  await stale.goto(page.url())
  await expect(body(stale)).toBeEditable()
  await body(page).fill('Confirmed text from the first tab')
  await expect(saved(page)).toBeVisible()
  await titleInput(stale).fill('Title from the stale tab')
  await expect(stale.getByRole('main').getByRole('alert')).toContainText('changed elsewhere')
  const button = stale.getByRole('button', { name: 'Download draft' })
  const [download] = await Promise.all([stale.waitForEvent('download'), button.click()])
  expect(await readFile(await download.path(), 'utf8')).toContain('Title from the stale tab')
  await page.reload()
  await expect(titleInput(page)).toHaveValue(title)
  await expect(body(page)).toHaveText('Confirmed text from the first tab')
})

test('a lost acknowledgement replays once before saving newer edits', async ({ page }) => {
  await signIn(page)
  const title = `QA Lost acknowledgement ${Date.now()}`
  await createDocument(page, title)
  await expect(saved(page)).toBeVisible()
  const api = `/api${new URL(page.url()).pathname}`
  const baseline = (await (await page.request.get(api)).json()).revision
  const attempts: SaveRequest[] = []
  await page.route('**/api/documents/*', async route => {
    if (route.request().method() !== 'PATCH') return route.continue()
    attempts.push(route.request().postDataJSON())
    if (attempts.length !== 1) return route.continue()
    const response = await route.fetch()
    expect(response.ok()).toBe(true)
    await route.abort()
  })

  await body(page).fill('First committed edit')
  await expect(page.getByRole('button', { name: /Unsaved.*Retry/ })).toBeVisible()
  await body(page).fill('Newest edit queued during recovery')
  await expect(saved(page)).toBeVisible()
  expect(attempts).toHaveLength(3)
  expect(attempts[1]).toEqual(attempts[0])
  expect(attempts[2].baseRevision).toBe(baseline + 1)
  expect((await page.request.patch(api, { data: attempts[0] })).status()).toBe(409)
  expect((await (await page.request.get(api)).json()).revision).toBe(baseline + 2)
  await page.reload()
  await expect(body(page)).toHaveText('Newest edit queued during recovery')
})

test('pasted links save and a corrected rejected edit restarts autosave', async ({ page }) => {
  await signIn(page)
  await createDocument(page, `QA Paste and recover ${Date.now()}`)
  await expect(saved(page)).toBeVisible()
  await body(page).focus()
  await body(page).evaluate(element => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/html', '<a href="https://example.com" rel="nofollow" class="external">Example</a>')
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  await expect(body(page).getByRole('link', { name: 'Example' })).toHaveAttribute('href', 'https://example.com')
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await expect(body(page).getByRole('link', { name: 'Example' })).toBeVisible()

  let rejectNextSave = true
  await page.route('**/api/documents/*', async route => {
    if (route.request().method() !== 'PATCH' || !rejectNextSave) return route.continue()
    rejectNextSave = false
    await route.fulfill({ status: 400, json: { error: 'Unsupported document formatting.' } })
  })
  await titleInput(page).fill('Rejected title')
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Unsupported document formatting.')
  await expect(page.getByRole('button', { name: 'Download draft' })).toBeVisible()
  await titleInput(page).fill('Corrected title')
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await expect(titleInput(page)).toHaveValue('Corrected title')
})

test('table controls stop at the same row and column limits as saving', async ({ page }) => {
  await signIn(page)
  function table(rows: number, columns: number) {
    return { type: 'table', content: Array.from({ length: rows }, () => ({
      type: 'tableRow', content: Array.from({ length: columns }, () => ({
        type: 'tableCell', content: [{ type: 'paragraph' }],
      })),
    })) }
  }
  const response = await page.request.post('/api/documents', {
    data: { title: `QA Table limits ${Date.now()}`, content: { type: 'doc', content: [
      table(maxTableRows - 1, 1), table(1, maxTableColumns - 1),
    ] } },
  })
  expect(response.ok()).toBe(true)
  await page.goto(`/documents/${(await response.json()).id}`)
  const tables = body(page).locator('table')
  await tables.first().locator('td').first().click()
  const addRow = page.getByRole('button', { name: 'Add row' })
  await addRow.click()
  await expect(addRow).toBeDisabled()
  await expect(tables.first().locator('tr')).toHaveCount(maxTableRows)
  await expect(saved(page)).toBeVisible()

  await tables.last().locator('td').first().click()
  const addColumn = page.getByRole('button', { name: 'Add column' })
  await addColumn.click()
  await expect(addColumn).toBeDisabled()
  await expect(tables.last().locator('td')).toHaveCount(maxTableColumns)
  await expect(saved(page)).toBeVisible()
})

test.describe('touch editing', () => {
  test.use({ hasTouch: true, isMobile: true })

  test('the mobile toolbar leaves room to write in portrait and landscape', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await signIn(page)
    await createDocument(page, `QA Mobile ${Date.now()}`)
    const toolbar = page.getByRole('group', { name: 'Text formatting' })
    const more = toolbar.getByRole('button', { name: 'More formatting' })
    const font = toolbar.getByRole('combobox', { name: 'Font family' })
    const firstLine = body(page).locator('p').first()
    for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      await expect(more).toHaveAttribute('aria-expanded', 'false')
      await expect(font).toBeHidden()
      await expect(firstLine, `First writing line at ${viewport.width} × ${viewport.height}`).toBeInViewport({ ratio: 1 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
    }

    await firstLine.tap()
    await toolbar.getByRole('button', { name: 'Numbered list', exact: true }).tap()
    await page.keyboard.insertText('A mobile list item')
    await expect(body(page).locator('ol li')).toHaveText('A mobile list item')
    await page.keyboard.press('Shift+Home')
    await more.tap()
    await expect(more).toHaveAttribute('aria-expanded', 'true')
    await font.selectOption({ label: 'Arial' })
    await expect(body(page).locator('ol li span')).toHaveCSS('font-family', /Arial/)
    await more.tap()
    await expect(font).toBeHidden()
    await expect(saved(page)).toBeVisible()
  })
})

test('rich formatting and page layout persist across a reload', async ({ page }) => {
  const title = `QA Layout ${Date.now()}`
  const text = 'A centered draft line'
  await signIn(page)
  const created = await page.request.post('/api/documents', {
    data: { title, content: { type: 'doc', attrs: { pageFormat: 'a4', pageMargins: 'wide' }, content: [{ type: 'paragraph' }] } },
  })
  expect(created.status()).toBe(201)
  await page.goto(`/documents/${(await created.json()).id}`)
  await body(page).click()
  await page.keyboard.insertText(text)
  await body(page).press('Shift+Home')
  await page.getByRole('button', { name: 'Strikethrough', exact: true }).click()
  await page.getByRole('combobox', { name: 'Font family', exact: true }).selectOption({ label: 'Arial' })
  await page.getByRole('combobox', { name: 'Alignment', exact: true }).selectOption('center')
  await expect(saved(page)).toBeVisible()

  const response = await page.request.get(`/api${new URL(page.url()).pathname}`)
  expect(response.ok()).toBe(true)
  expect((await response.json()).content.attrs).toMatchObject({
    pageFormat: 'a4',
    pageMargins: 'wide',
  })

  await page.reload()
  await expect(titleInput(page)).toHaveValue(title)
  const paragraph = body(page).locator('p').filter({ hasText: text })
  await expect(paragraph).toHaveCSS('text-align', 'center')
  await expect(paragraph.locator('s')).toHaveText(text)
  await expect(paragraph.locator('span').filter({ hasText: text })).toHaveCSS('font-family', /Arial/)
  await expect(page.getByRole('combobox', { name: 'Page format' })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Page margins' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(Insert|Delete) page break$/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Focus view', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Font family' })).toBeHidden()
  await expect(body(page)).toBeEditable()
  await page.getByRole('button', { name: 'Exit focus view', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Font family' })).toBeVisible()
})

test('a forced page break separates pages and the continuous editor stays editable', async ({ page }) => {
  const before = 'Before the page break'
  const after = 'After the page break'
  await signIn(page)
  const created = await page.request.post('/api/documents', {
    data: {
      title: `QA Saved Page Break ${Date.now()}`,
      content: { type: 'doc', content: [
        { type: 'paragraph', content: [{ type: 'text', text: before }] },
        { type: 'pageBreak' },
        { type: 'paragraph', content: [{ type: 'text', text: after }] },
      ] },
    },
  })
  expect(created.status()).toBe(201)
  await page.goto(`/documents/${(await created.json()).id}`)
  await expect(body(page).locator('[data-page-break="true"]')).toHaveCount(1)

  await page.getByRole('button', { name: 'Pages view', exact: true }).click()
  const preview = page.frameLocator('iframe[title="Paginated document preview"]')
  const pages = preview.locator('.pagedjs_page')
  await expect(pages).toHaveCount(2)
  await expect(pages.first()).toContainText(before)
  await expect(pages.first()).not.toContainText(after)
  await expect(pages.last()).toContainText(after)

  await page.getByRole('button', { name: 'Continuous view', exact: true }).click()
  await expect(body(page)).toBeEditable()
  await expect(body(page).locator('[data-page-break="true"]')).toHaveCount(1)
  await body(page).press('Control+End')
  await page.keyboard.insertText(' and editable again')
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await expect(body(page)).toContainText('After the page break and editable again')
  await expect(body(page).locator('[data-page-break="true"]')).toHaveCount(1)
})

test('pages view automatically paginates a long document without dropping text', async ({ page }) => {
  await signIn(page)
  const first = 'First automatic pagination paragraph'
  const last = 'Last automatic pagination paragraph'
  const lines = [first, ...Array.from({ length: 64 }, (_, index) =>
    `Paragraph ${index + 1}. ${'The editor lays out this text across multiple pages. '.repeat(5)}`,
  ), last]
  const response = await page.request.post('/api/documents', {
    data: {
      title: `QA Automatic Pagination ${Date.now()}`,
      content: {
        type: 'doc',
        content: lines.map(text => ({
          type: 'paragraph',
          content: [{ type: 'text', text }],
        })),
      },
    },
  })
  expect(response.status()).toBe(201)
  const { id } = await response.json()
  await page.goto(`/documents/${id}`)
  await expect(body(page)).toBeEditable()

  await page.getByRole('button', { name: 'Pages view', exact: true }).click()
  const preview = page.frameLocator('iframe[title="Paginated document preview"]')
  const pages = preview.locator('.pagedjs_page')
  await expect(pages.nth(1)).toBeVisible()
  await expect(pages.first()).toContainText(first)
  await expect(pages.last()).toContainText(last)
  await expect(preview.locator('[contenteditable="true"]')).toHaveCount(0)
  const rendered = (await preview.locator('.pagedjs_page_content p').allTextContents()).join(' ')
  expect(rendered.replace(/\s+/g, ' ').trim()).toBe(lines.join(' ').replace(/\s+/g, ' ').trim())
})
