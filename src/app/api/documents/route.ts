import type { Draft } from '@/lib/contracts'
import { createDocument, listDocuments, requireUser, respondError } from '@/lib/server/documents'
import { json, readJson } from '@/lib/server/http'

export async function GET() {
  try {
    const user = await requireUser()
    return json(await listDocuments(user.id))
  } catch (error) {
    return respondError(error)
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser()
    return json(await createDocument(user.id, await readJson(request) as Draft), 201)
  } catch (error) {
    return respondError(error)
  }
}
