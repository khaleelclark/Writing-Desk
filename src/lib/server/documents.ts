import { and, asc, desc, eq, exists, or, sql } from 'drizzle-orm'
import { validateDraft } from '../editor-schema'
import type {
  DocumentDetail,
  DocumentList,
  DocumentSummary,
  Draft,
  SaveAcknowledgement,
  SaveRequest,
} from '../contracts'
import { database } from './db'
import { ApiError } from './http'
import { demoUsers, documents, viewerGrants } from './schema'

export { respondError } from './http'
export { requireUser } from './session'

const summaryFields = {
  id: documents.id,
  title: documents.title,
  updatedAt: documents.updatedAt,
  ownerName: demoUsers.name,
}
const documentFields = {
  ...summaryFields,
  ownerId: documents.ownerId,
  content: documents.content,
  revision: documents.revision,
}

function summaryOf(row: Omit<DocumentSummary, 'updatedAt'> & { updatedAt: Date }): DocumentSummary {
  return { id: row.id, title: row.title, ownerName: row.ownerName, updatedAt: row.updatedAt.toISOString() }
}

function canRead(userId: string) {
  const matchingGrant = database().select({ documentId: viewerGrants.documentId }).from(viewerGrants)
    .where(and(eq(viewerGrants.documentId, documents.id), eq(viewerGrants.viewerId, userId)))
  return or(eq(documents.ownerId, userId), exists(matchingGrant))
}

function checkId(id: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    throw new ApiError(404, 'Document not found.')
  }
}

async function requireOwner(userId: string, id: string) {
  checkId(id)
  const [row] = await database().select({ ownerId: documents.ownerId }).from(documents)
    .where(and(eq(documents.id, id), canRead(userId)))
  if (!row) throw new ApiError(404, 'Document not found.')
  if (row.ownerId !== userId) throw new ApiError(403, 'Only the owner can change this document.')
}

export function parseDraft(value: unknown): Draft {
  try {
    return validateDraft(value)
  } catch (error) {
    throw new ApiError(400, error instanceof Error ? error.message : 'Enter a valid document.')
  }
}

export async function listDocuments(userId: string): Promise<DocumentList> {
  const rows = await database().select({ ...summaryFields, ownerId: documents.ownerId })
    .from(documents)
    .innerJoin(demoUsers, eq(documents.ownerId, demoUsers.id))
    .where(canRead(userId))
    .orderBy(desc(documents.updatedAt), asc(documents.id))

  const list: DocumentList = { myDocuments: [], sharedWithMe: [] }
  for (const row of rows) {
    const items = row.ownerId === userId ? list.myDocuments : list.sharedWithMe
    items.push(summaryOf(row))
  }
  return list
}

export async function getDocument(userId: string, id: string): Promise<DocumentDetail> {
  checkId(id)
  const [row] = await database().select({
    ...documentFields,
    viewerIds: sql<string[]>`case when ${documents.ownerId} = ${userId} then array(
      select ${viewerGrants.viewerId} from ${viewerGrants}
      where ${viewerGrants.documentId} = ${documents.id} order by ${viewerGrants.viewerId}
    ) else array[]::text[] end`,
  }).from(documents)
    .innerJoin(demoUsers, eq(documents.ownerId, demoUsers.id))
    .where(and(eq(documents.id, id), canRead(userId)))

  if (!row) throw new ApiError(404, 'Document not found.')
  return {
    ...summaryOf(row),
    content: row.content,
    revision: row.revision,
    role: row.ownerId === userId ? 'owner' : 'viewer',
    viewerIds: row.viewerIds,
  }
}

export async function createDocument(userId: string, draft: Draft): Promise<DocumentDetail> {
  const checked = parseDraft(draft)
  return database().transaction(async tx => {
    const [owner] = await tx.select({ name: demoUsers.name }).from(demoUsers).where(eq(demoUsers.id, userId))
    if (!owner) throw new ApiError(401, 'Sign in to continue.')
    const [row] = await tx.insert(documents).values({ ownerId: userId, ...checked }).returning()
    return {
      ...summaryOf({ ...row, ownerName: owner.name }),
      content: row.content,
      revision: row.revision,
      role: 'owner',
      viewerIds: [],
    }
  })
}

export async function saveDocument(
  userId: string,
  id: string,
  value: unknown,
): Promise<SaveAcknowledgement> {
  await requireOwner(userId, id)

  const { editId, baseRevision } = (value ?? {}) as Partial<SaveRequest>
  if (typeof editId !== 'string' || !editId.trim() || editId.length > 256) {
    throw new ApiError(400, 'Enter a valid edit ID.')
  }
  if (typeof baseRevision !== 'number' || !Number.isSafeInteger(baseRevision) || baseRevision < 0) {
    throw new ApiError(400, 'Reload the document before saving again.')
  }
  const draft = parseDraft(value)
  return database().transaction(async tx => {
    // Serialize the revision check, replay acknowledgement, and write on the same row.
    const ownerDocument = and(eq(documents.id, id), eq(documents.ownerId, userId))
    const acknowledgement = { revision: documents.revision, updatedAt: documents.updatedAt }
    const [current] = await tx.select({ ...acknowledgement, lastEditId: documents.lastEditId })
      .from(documents).where(ownerDocument).for('update')
    if (!current) throw new ApiError(404, 'Document not found.')
    if (current.lastEditId === editId && current.revision === baseRevision + 1) {
      return { editId, revision: current.revision, updatedAt: current.updatedAt.toISOString() }
    }
    if (current.revision !== baseRevision || current.lastEditId === editId) {
      throw new ApiError(409, 'This document changed elsewhere. Download your draft before reloading.')
    }
    const [saved] = await tx.update(documents)
      .set({ ...draft, lastEditId: editId, revision: current.revision + 1, updatedAt: sql`clock_timestamp()` })
      .where(ownerDocument).returning(acknowledgement)
    return { editId, revision: saved.revision, updatedAt: saved.updatedAt.toISOString() }
  })
}

export async function setSharing(
  userId: string,
  id: string,
  value: unknown,
): Promise<{ viewerIds: string[] }> {
  await requireOwner(userId, id)

  const { viewerId, allowed } = (value ?? {}) as { viewerId?: unknown; allowed?: unknown }
  if (typeof viewerId !== 'string' || viewerId === userId || typeof allowed !== 'boolean') {
    throw new ApiError(400, 'Choose another demo account and a sharing setting.')
  }

  return database().transaction(async tx => {
    // Serialize permission changes and their acknowledgements for this document.
    const [owner] = await tx.select({ id: documents.id }).from(documents)
      .where(and(eq(documents.id, id), eq(documents.ownerId, userId))).for('update')
    if (!owner) throw new ApiError(404, 'Document not found.')
    const [viewer] = await tx.select({ id: demoUsers.id }).from(demoUsers).where(eq(demoUsers.id, viewerId))
    if (!viewer) throw new ApiError(400, 'Choose another demo account.')

    if (allowed) {
      await tx.insert(viewerGrants).values({ documentId: id, viewerId }).onConflictDoNothing()
    } else {
      await tx.delete(viewerGrants)
        .where(and(eq(viewerGrants.documentId, id), eq(viewerGrants.viewerId, viewerId)))
    }
    const grants = await tx.select({ id: viewerGrants.viewerId }).from(viewerGrants)
      .where(eq(viewerGrants.documentId, id)).orderBy(asc(viewerGrants.viewerId))
    return { viewerIds: grants.map(grant => grant.id) }
  })
}
