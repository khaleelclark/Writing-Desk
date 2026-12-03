import { requireUser, respondError, setSharing } from '@/lib/server/documents'
import { json, readJson } from '@/lib/server/http'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser()
    return json(await setSharing(user.id, (await params).id, await readJson(request)))
  } catch (error) {
    return respondError(error)
  }
}
