import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import type { RichText } from '../contracts'

export const demoUsers = pgTable('demo_users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
})

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id').notNull().references(() => demoUsers.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
})

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => demoUsers.id),
  title: text('title').notNull(),
  content: jsonb('content').$type<RichText>().notNull(),
  revision: integer('revision').notNull().default(0),
  lastEditId: text('last_edit_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [index('documents_owner_idx').on(table.ownerId)])

export const viewerGrants = pgTable('viewer_grants', {
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  viewerId: text('viewer_id').notNull().references(() => demoUsers.id, { onDelete: 'cascade' }),
}, table => [
  primaryKey({ columns: [table.documentId, table.viewerId] }),
  index('viewer_grants_viewer_idx').on(table.viewerId),
])
