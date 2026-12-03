import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

export function connect(url: string | undefined, max = 1) {
  if (!url) throw new Error('Set DATABASE_URL to a Postgres connection string.')
  // Neon pooled connections use transaction pooling. This also works with ordinary Postgres.
  const client = postgres(url, { max, prepare: false, idle_timeout: 20, connect_timeout: 10 })
  return { client, db: drizzle(client) }
}

const databaseGlobal = globalThis as typeof globalThis & {
  writingDeskDatabase?: ReturnType<typeof connect>
}

export function database() {
  databaseGlobal.writingDeskDatabase ??= connect(process.env.DATABASE_URL, 5)
  return databaseGlobal.writingDeskDatabase.db
}
