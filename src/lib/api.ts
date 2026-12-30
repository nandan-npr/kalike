export type ApiMeta = { page?: number; limit?: number; total?: number; pages?: number }
type ApiEnvelope<T> = { data: T; meta?: ApiMeta; error?: { code?: string; message?: string; details?: unknown; retryAfterSeconds?: number } }

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message: string, public status: number, public code = 'REQUEST_FAILED', public details?: unknown, public retryAfterSeconds?: number) {
    super(message)
    this.name = 'ApiError'
  }
}

let refreshPromise: Promise<boolean> | null = null
const noRefreshPaths = new Set(['/auth/login', '/auth/admin/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password', '/auth/refresh'])
async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${apiBase}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => { refreshPromise = null })
  }
  return refreshPromise
}

export async function apiRequest<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal; headers?: HeadersInit } = {}, retry = true): Promise<{ data: T; meta?: ApiMeta }> {
  const url = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`
  const headers = new Headers(options.headers)
  let body: BodyInit | undefined
  if (options.body instanceof FormData || options.body instanceof Blob || typeof options.body === 'string') body = options.body
  else if (options.body !== undefined) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(options.body) }
  try {
    const response = await fetch(url, { method: options.method ?? 'GET', body, headers, signal: options.signal, credentials: 'include' })
    if (response.status === 401 && retry && !noRefreshPaths.has(path.split('?')[0]!)) {
      if (await refreshSession()) return apiRequest<T>(path, options, false)
    }
    const payload = await response.json().catch(() => ({})) as ApiEnvelope<T>
    if (!response.ok) {
      const retryAfter = Number(payload.error?.retryAfterSeconds ?? response.headers.get('Retry-After'))
      throw new ApiError(payload.error?.message ?? `Request failed (${response.status}).`, response.status, payload.error?.code, payload.error?.details, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined)
    }
    return { data: payload.data, meta: payload.meta }
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('KALIKE could not reach the server. Check that the backend is running and try again.', 0, 'API_UNAVAILABLE')
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal; headers?: HeadersInit } = {}) {
  return (await apiRequest<T>(path, options)).data
}

export async function apiBlob(path: string) {
  const url = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`
  const request = () => fetch(url, { credentials: 'include' })
  let response = await request()
  if (response.status === 401 && await refreshSession()) response = await request()
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>
    throw new ApiError(payload.error?.message ?? `Download failed (${response.status}).`, response.status, payload.error?.code)
  }
  return { blob: await response.blob(), fileName: response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/)?.[1] ?? 'resume' }
}
