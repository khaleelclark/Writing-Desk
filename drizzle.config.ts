import { defineConfig } from 'drizzle-kit'
import { migrationDatabaseUrl } from './src/lib/server/db-cli'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/lib/server/schema.ts',
  out: './drizzle',
  dbCredentials: { url: migrationDatabaseUrl() ?? '' },
})
