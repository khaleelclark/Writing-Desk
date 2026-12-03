/** JSON shape on the wire. Server-side validation also checks the editor schema. */
export type RichText = {
  type: string
  attrs?: Record<string, unknown>
  content?: RichText[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

export const emptyDocument: RichText = { type: 'doc', content: [{ type: 'paragraph' }] }

export type Draft = { title: string; content: RichText }
export type DemoUser = { id: string; name: string }
export type DocumentSummary = {
  id: string
  title: string
  updatedAt: string
  ownerName: string
}
export type DocumentDetail = Draft & DocumentSummary & {
  role: 'owner' | 'viewer'
  revision: number
  viewerIds: string[]
}
export type SessionResponse = { user: DemoUser | null; demoUsers: DemoUser[] }
export type DocumentList = { myDocuments: DocumentSummary[]; sharedWithMe: DocumentSummary[] }
export type SaveRequest = Draft & { editId: string; baseRevision: number }
export type SaveAcknowledgement = { editId: string; revision: number; updatedAt: string }
export type ApiError = { error: string }

export const maxTitleLength = 160
export const maxContentBytes = 1_000_000
export const maxTableRows = 100
export const maxTableColumns = 30
