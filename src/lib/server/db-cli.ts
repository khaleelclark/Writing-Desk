import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'

export function migrationDatabaseUrl() {
  for (const path of ['.env.local', '.env']) {
    if (existsSync(path)) loadEnvFile(path)
  }
  return process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
}
