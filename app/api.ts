export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  workspace?: string,
): Promise<T> {
  const res = await fetch('/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-ChatDocument': '1',
      ...(workspace ? { 'X-Workspace': workspace } : {}),
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null
  if (!res.ok || !data)
    throw new ApiError(
      res.status,
      typeof data?.error === 'string'
        ? data.error
        : 'Unable to reach the service. Please try again.',
    )
  return data
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.'
}

export type User = { id: string; email: string | null; expires: number | null }
