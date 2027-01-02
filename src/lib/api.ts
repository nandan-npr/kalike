export type ApiMeta = { page?: number; limit?: number; total?: number; pages?: number }
type ApiEnvelope<T> = { data: T; meta?: ApiMeta; error?: { code?: string; message?: string; details?: unknown; retryAfterSeconds?: number } }
type ApiOptions = { method?: string; body?: unknown; signal?: AbortSignal; headers?: HeadersInit; timeoutMs?: number }

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '')

export function apiFileUrl(path: string): string {
  const endpoint = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`
  return new URL(endpoint, window.location.href).toString()
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public code = 'REQUEST_FAILED', public details?: unknown, public retryAfterSeconds?: number) {
    super(message)
    this.name = 'ApiError'
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 20000) {
  const controller = new AbortController()
  let timedOut = false
  const timeout = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const externalSignal = init.signal
  const abortFromCaller = () => controller.abort(externalSignal?.reason)
  if (externalSignal?.aborted) abortFromCaller()
  else externalSignal?.addEventListener('abort', abortFromCaller, { once: true })

  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (error) {
    if (timedOut) throw new ApiError('The server took too long to respond. Please try again.', 0, 'API_TIMEOUT')
    throw error
  } finally {
    window.clearTimeout(timeout)
    externalSignal?.removeEventListener('abort', abortFromCaller)
  }
}

let refreshPromise: Promise<boolean> | null = null
const noRefreshPaths = new Set(['/auth/login', '/auth/admin/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password', '/auth/refresh'])
async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = fetchWithTimeout(`${apiBase}/auth/refresh`, { method: 'POST', credentials: 'include' }, 8000)
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => { refreshPromise = null })
  }
  return refreshPromise
}

export async function apiRequest<T>(path: string, options: ApiOptions = {}, retry = true): Promise<{ data: T; meta?: ApiMeta }> {
  const url = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`
  const headers = new Headers(options.headers)
  let body: BodyInit | undefined
  if (options.body instanceof FormData || options.body instanceof Blob || typeof options.body === 'string') body = options.body
  else if (options.body !== undefined) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(options.body) }
  try {
    const response = await fetchWithTimeout(url, { method: options.method ?? 'GET', body, headers, signal: options.signal, credentials: 'include' }, options.timeoutMs ?? 20000)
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

export async function api<T>(path: string, options: ApiOptions = {}) {
  return (await apiRequest<T>(path, options)).data
}

function getDownloadFileName(contentDisposition: string | null, mimeType: string): string {
  if (contentDisposition) {
    const parameters = contentDisposition.split(';').slice(1).map((part) => part.trim())
    const encodedParameter = parameters.find((part) => part.toLowerCase().startsWith('filename*='))
    if (encodedParameter) {
      let encodedName = encodedParameter.slice('filename*='.length).trim()
      if (encodedName.startsWith('\"') && encodedName.endsWith('\"')) encodedName = encodedName.slice(1, -1)
      const charsetSeparator = encodedName.indexOf(\"''\")
      if (charsetSeparator >= 0) encodedName = encodedName.slice(charsetSeparator + 2)
      try {
        const decodedName = decodeURIComponent(encodedName)
        if (decodedName) return decodedName
      } catch {
        // Fall back to the regular filename parameter when the encoded name is malformed.
      }
    }

    const regularParameter = parameters.find((part) => part.toLowerCase().startsWith('filename='))
    if (regularParameter) {
      let fileName = regularParameter.slice('filename='.length).trim()
      if (fileName.startsWith('\"') && fileName.endsWith('\"')) fileName = fileName.slice(1, -1)
      if (fileName) return fileName
    }
  }

  if (mimeType === 'application/pdf') return 'resume.pdf'
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'resume.docx'
  return 'resume'
}
export async function apiBlob(path: string) {
  const url = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`
  const request = () => fetchWithTimeout(url, { credentials: 'include', cache: 'no-store' }, 20000)
  let response = await request()
  if (response.status === 401 && await refreshSession()) response = await request()
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>
    throw new ApiError(payload.error?.message ?? `Download failed (${response.status}).`, response.status, payload.error?.code)
  }
  const blob = await response.blob()
  if (blob.size === 0) throw new ApiError('The resume file is empty. Please upload it again.', 500, 'RESUME_DOWNLOAD_EMPTY')
  return { blob, fileName: getDownloadFileName(response.headers.get('Content-Disposition'), blob.type) }
}
