import app from '../server/dist/src/app.js'

export default function handler(req, res) {
  const rawPath = req.query && req.query.__path
  const suffix = Array.isArray(rawPath) ? rawPath.join('/') : rawPath

  if (typeof suffix === 'string' && suffix.length > 0) {
    const currentUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    currentUrl.searchParams.delete('__path')
    const normalizedSuffix = suffix.split('/').filter(Boolean).join('/')
    req.url = `/api/${normalizedSuffix}${currentUrl.search ? currentUrl.search : ''}`
  }

  return app(req, res)
}
