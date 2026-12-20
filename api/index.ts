import app from '../server/src/app.js'

type VercelRequest = {
  url?: string
  headers: { host?: string }
  query: Record<string, string | string[] | undefined>
}
type VercelResponse = unknown

export default function handler(req: VercelRequest, res: VercelResponse): void {
  const rawPath = req.query.__path
  const suffix = Array.isArray(rawPath) ? rawPath.join('/') : rawPath
  if (typeof suffix === 'string' && suffix.length > 0) {
    const currentUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    currentUrl.searchParams.delete('__path')
    const normalizedSuffix = suffix.split('/').filter(Boolean).join('/')
    req.url = `/api/${normalizedSuffix}${currentUrl.search ? currentUrl.search : ''}`
  }
  app(req as never, res as never)
}
