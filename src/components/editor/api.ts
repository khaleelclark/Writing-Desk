import type { ApiError } from '@/lib/contracts'

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init })
  if (!response.ok) {
    const body: Partial<ApiError> | null = await response.json().catch(() => null)
    throw new ApiRequestError(body?.error || 'The request could not be completed.', response.status)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export function jsonRequest(method: 'PATCH' | 'POST' | 'PUT', body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : 'Could not connect. Please try again.'
}

export function documentPath(id: string): string {
  return `/documents/${encodeURIComponent(id)}`
}
