import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { env } from '../config/env.js'
import { asyncRoute, HttpError } from '../http/errors.js'
import { getSmtpFailureMetadata, isContactMailerConfigured, sendContactEmail } from '../services/mailer.js'

const router = Router()
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1_000,
  limit: env.NODE_ENV === 'test' ? 1_000 : 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).json({ error: { code: 'CONTACT_RATE_LIMITED', message: 'Too many messages were submitted. Please try again later.' } })
  },
})

const cleanHeaderValue = (value: string) => !/[\r\n]/.test(value)
const contactSchema = z.object({
  name: z.string().trim().min(2).max(120).refine(cleanHeaderValue, 'Name contains an invalid character.'),
  email: z.email().max(254).transform((value) => value.trim().toLowerCase()),
  subject: z.string().trim().min(3).max(160).refine(cleanHeaderValue, 'Subject contains an invalid character.'),
  message: z.string().trim().min(10).max(5_000),
})

router.post('/', contactLimiter, asyncRoute(async (req, res) => {
  const message = contactSchema.parse(req.body)
  if (!isContactMailerConfigured()) {
    throw new HttpError(503, 'CONTACT_EMAIL_UNAVAILABLE', 'Contact message delivery is temporarily unavailable. Please try again later.')
  }

  try {
    await sendContactEmail(message)
  } catch (error) {
    req.log?.error({ requestId: req.id, ...getSmtpFailureMetadata(error) }, 'Contact message delivery failed')
    throw new HttpError(503, 'CONTACT_EMAIL_UNAVAILABLE', 'Contact message delivery failed. Please try again later.')
  }

  res.status(202).json({ data: { message: 'Your message was accepted by the KALIKE mail service.' } })
}))

export default router
