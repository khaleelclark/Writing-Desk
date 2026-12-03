import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { connect } from '../src/lib/server/db'
import { migrationDatabaseUrl } from '../src/lib/server/db-cli'

async function main() {
  const { client, db } = connect(migrationDatabaseUrl())
  try {
    await migrate(db, { migrationsFolder: './drizzle' })
    console.log('Database migrations applied.')
  } finally {
    await client.end()
  }
}

main().catch(error => {
  console.error('Migration failed:', error)
  process.exitCode = 1
})
