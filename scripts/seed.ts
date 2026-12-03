import { connect } from '../src/lib/server/db'
import { migrationDatabaseUrl } from '../src/lib/server/db-cli'
import { demoUsers, documents } from '../src/lib/server/schema'
import type { RichText } from '../src/lib/contracts'

function paragraph(text: string): RichText {
  return { type: 'paragraph', content: [{ type: 'text', text }] }
}

function sample(heading: string, summary: string, items: string[]): RichText {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: heading }] },
      paragraph(summary),
      { type: 'bulletList', content: items.map(text => ({ type: 'listItem', content: [paragraph(text)] })) },
    ],
  }
}

async function main() {
  const { client, db } = connect(migrationDatabaseUrl())
  try {
    await db.insert(demoUsers).values([
      { id: 'alex', name: 'Alex' },
      { id: 'sam', name: 'Sam' },
    ]).onConflictDoNothing({ target: demoUsers.id })
    await db.insert(documents).values([
      {
        id: 'c1ae49d0-a271-4327-864e-1589cd6621a4',
        ownerId: 'alex',
        title: 'Community garden meeting notes',
        content: sample('Saturday workday', 'We’ll meet by the tool shed at 9 a.m. and finish before lunch. Bring gloves and a water bottle.', [
          'Clear the path alongside the raised beds.',
          'Plant the herb seedlings near the entrance.',
          'Ask neighbors which shifts they can cover in July.',
        ]),
      },
      {
        id: 'a05ce4b0-a61e-4656-9aee-cadfde4329a5',
        ownerId: 'alex',
        title: 'A weekend in Portland',
        content: sample('Saturday itinerary', 'Keep the afternoon open so we can linger over lunch or spend more time at the bookstore.', [
          'Start with coffee and breakfast in the neighborhood.',
          'Spend the late morning at the Japanese Garden.',
          'Pick up something for dinner on the way back.',
        ]),
      },
      {
        id: 'f4d46087-d1a5-4bd9-bdc7-e17d983376f1',
        ownerId: 'sam',
        title: 'Book club discussion notes',
        content: sample('Questions for Thursday', 'Let’s open with a favorite passage from the book, then spend the last ten minutes choosing next month’s read.', [
          'Which character changed the most?',
          'What did you notice about the setting?',
          'Would you recommend this book to a friend?',
        ]),
      },
    ]).onConflictDoNothing({ target: documents.id })
    console.log('Demo accounts and starter documents are ready.')
  } finally {
    await client.end()
  }
}

main().catch(error => {
  console.error('Seeding failed:', error)
  process.exitCode = 1
})
