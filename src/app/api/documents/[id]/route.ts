import { getDocument, requireUser, respondError, saveDocument } from '@/lib/server/documents'
import { json, readJson } from '@/lib/server/http'

type Context = { params: Promise<{ id: string }> }

export async function GET(_request: Request, context: Context) {
  try {
    const user = await requireUser()
    return json(await getDocument(user.id, (await context.params).id))
  } catch (error) {
    return respondError(error)
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const user = await requireUser()
    return json(await saveDocument(user.id, (await context.params).id, await readJson(request)))
  } catch (error) {
    return respondError(error)
  }
}
