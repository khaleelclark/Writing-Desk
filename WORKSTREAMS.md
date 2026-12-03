# Writing Desk integration contract

Lead owns `src/lib/contracts.ts`, `src/lib/editor-schema.ts`, package/config files (except Playwright config), `src/app/layout.tsx`, `src/app/globals.css`, and final integration.

| Owner | Files |
| --- | --- |
| Editor and Save UX | `src/app/page.tsx`, `src/app/documents/[id]/page.tsx`, `src/components/editor/**` |
| Persistence and Sharing | `src/app/api/**` except import, `src/lib/server/**`, `drizzle/**`, `drizzle.config.ts`, `scripts/migrate.ts`, `scripts/seed.ts` |
| Import and Export | `src/app/api/import/route.ts`, `src/lib/import/**`, `src/components/import-export/**` |
| Verification and Release | `playwright.config.ts`, `tests/**`, `README.md`, `submission/**`, deployment |

All JSON errors are `{error: string}`. JSON reads are never cached, and session uses an HttpOnly same-site cookie. Unauthorized calls return 401. A document the caller cannot read returns 404. A viewer attempting a write returns 403.

- GET /api/session returns `SessionResponse`. POST /api/session accepts `{userId}` and returns `SessionResponse`. DELETE /api/session clears the session and returns 204.
- GET /api/documents returns `DocumentList`. POST /api/documents accepts `Draft` and returns `DocumentDetail` with 201. New blank document uses `{title:"Untitled document",content:emptyDocument}`.
- GET /api/documents/:id returns `DocumentDetail`. PATCH accepts `SaveRequest`, atomically replaces the full draft, increments the server revision, and returns `SaveAcknowledgement` after commit. The request includes its base revision and a unique edit ID. A retry of the most recently committed edit receives the same acknowledgement. A stale base revision returns HTTP 409 and leaves the stored document intact.
- PUT /api/documents/:id/sharing accepts `{viewerId,allowed:boolean}` and returns `{viewerIds:string[]}`. Only owner can change grants.
- POST /api/import accepts multipart `file`, validates and converts, then calls the same authorized creation service and returns `DocumentDetail` with 201. Persistence exports `requireUser():Promise<DemoUser>`, `createDocument(userId:string,draft:Draft):Promise<DocumentDetail>`, and `respondError(error:unknown):Response` from `@/lib/server/documents`. Import errors should return controlled JSON.
- Lead provides `editorExtensions()` and `validateDraft(value:unknown):Draft` in `@/lib/editor-schema`. Use StarterKit configured without link/strike/code/codeBlock/blockquote/horizontalRule, with Heading levels 1–3 and Underline. Browser uses `editorExtensions()`. Import uses `generateJSON(html,editorExtensions())` from @tiptap/html/server. Validator throws for invalid input.
- Import/export UI interface `@/components/import-export/ImportDocument` default component takes `{onImported:(document:DocumentDetail)=>void}`. `@/components/import-export/download-draft` exports `downloadDraft(draft:Draft):void`.

Editor UI is client-side and server APIs enforce all permissions. Shared styling and final integration belong to lead. Use `@/` mapped to `src/`.

## Rich editor preview

Use this separate worktree and Vercel preview with a dedicated database. The original production checkout and database remain the verified take-home.

- The lead extends the shared schema. Browser editing, import, HTML download, and page preview use the same `editorExtensions()`. Existing API responses, save semantics, and database schema stay compatible.
- The Tiptap root `doc.attrs` has `pageFormat: 'letter' | 'a4'` (default letter) and `pageMargins: 'normal' | 'narrow' | 'wide'` (default normal). Use `editor.chain().focus().updateAttributes('doc', attrs)` only if it works on the root. Otherwise use a ProseMirror transaction with `tr.setDocAttribute` so onUpdate and undo see the change. Lead provides `readPageLayout(content)` and `pageSize` / `pageMargin` constants via `@/lib/page-layout`.
- `pageBreak` is a root-level atom with HTML `<div data-page-break="true"></div>`. Insert it between top-level blocks. Styling gives a visible separator in the continuous editor and a forced break in paginated view. The continuous editor remains editable. Pages view uses a read-only, automatically paginated representation with Letter/A4 and margin settings. Preserve the live editor instance when switching views.
- Inline Tiptap TextStyleKit provides setFontFamily/setFontSize/setColor/setBackgroundColor/setLineHeight. TextAlign applies to heading and paragraph. StarterKit enables Link and Strikethrough. TableKit provides insertTable and basic table editing commands. Lead exports fontChoices, fontSizes, lineHeights, and normalizeLink from `@/lib/rich-formatting`. Fonts are the fallback stacks `Georgia, serif`, `Arial, sans-serif`, `Verdana, sans-serif`, `Times New Roman, serif`, and `Courier New, monospace`. Font sizes and spacing use controlled choices. Colors are six-digit hex, plus any equivalent normalized RGB on import. Link protocols are http, https, and mailto.
- Editor and Save UX owns the toolbar, continuous editor, layout controls, and mounting the pages preview. Import and Export owns `src/components/import-export/**`, `src/lib/import/**`, and `src/app/print-preview/**`. It exports a default `PagePreview` in `@/components/import-export/PagePreview` with props `{ content: RichText; title: string; zoom: number | 'fit' }`, where zoom is a percentage (100 is unchanged). Keep programmatic print inside this component if offered. Visually isolated Paged.js preview renders all text and tables and honors forced breaks.
- Verification and Release owns test/preview infrastructure and keeps take-home submission files intact. Persistence and Sharing reviews schema compatibility, authorization, and storage behavior without adding a migration unless needed.
