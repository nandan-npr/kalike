import type { Request } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'

export type LoginAudience = 'student' | 'admin'

export const LOGIN_RATE_WINDOW_MS = process.env.NODE_ENV === 'test' ? 15_000 : 15 * 60 * 1_000
export const STUDENT_LOGIN_FAILURE_LIMIT = process.env.NODE_ENV === 'test' ? 2 : 10
export const ADMIN_LOGIN_FAILURE_LIMIT = process.env.NODE_ENV === 'test' ? 2 : 8

type RequestWithRateLimit = Request & { rateLimit?: { resetTime?: Date } }

function requestKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown')
}

function cooldownSeconds(req: Request): number {
  const resetTime = (req as RequestWithRateLimit).rateLimit?.resetTime
  return Math.max(1, Math.ceil(((resetTime?.getTime() ?? Date.now() + LOGIN_RATE_WINDOW_MS) - Date.now()) / 1_000))
}

function createLoginLimiter(audience: LoginAudience, limit: number) {
  const middleware = rateLimit({
    windowMs: LOGIN_RATE_WINDOW_MS,
    limit,
    keyGenerator: requestKey,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      const retryAfterSeconds = cooldownSeconds(req)
      res.setHeader('Retry-After', String(retryAfterSeconds))
      res.status(429).json({ error: {
        code: 'LOGIN_RATE_LIMITED',
        message: `Too many unsuccessful ${audience} sign-in attempts. Please wait for the cooldown before trying again.`,
        retryAfterSeconds,
      } })
    },
  })

  return {
    middleware,
    resetFor: (req: Request) => middleware.resetKey(requestKey(req)),
  }
}

export const studentLoginLimiter = createLoginLimiter('student', STUDENT_LOGIN_FAILURE_LIMIT)
export const adminLoginLimiter = createLoginLimiter('admin', ADMIN_LOGIN_FAILURE_LIMIT)
