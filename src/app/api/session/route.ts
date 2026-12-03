import { ApiError, json, noStore, readJson, respondError } from '@/lib/server/http'
import { getSession, signIn, signOut } from '@/lib/server/session'

export async function GET() {
  try {
    return json(await getSession())
  } catch (error) {
    return respondError(error)
  }
}

export async function POST(request: Request) {
  try {
    const value = await readJson(request) as { userId?: unknown } | null
    if (typeof value?.userId !== 'string') throw new ApiError(400, 'Choose a demo account.')
    return json(await signIn(value.userId))
  } catch (error) {
    return respondError(error)
  }
}

export async function DELETE() {
  try {
    await signOut()
    return new Response(null, { status: 204, headers: noStore() })
  } catch (error) {
    return respondError(error)
  }
}
