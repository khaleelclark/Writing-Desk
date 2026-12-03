export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function noStore() {
  return { 'Cache-Control': 'no-store' }
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: noStore() })
}

export function respondError(error: unknown): Response {
  if (error instanceof ApiError) return json({ error: error.message }, error.status)
  console.error('Writing Desk API error', error instanceof Error ? error.name : typeof error)
  return json({ error: 'Something went wrong. Try again.' }, 500)
}

export async function readJson(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new ApiError(415, 'Send an application/json request.')
  }
  try {
    return await request.json()
  } catch {
    throw new ApiError(400, 'Enter valid JSON.')
  }
}
