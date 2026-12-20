import type { SendMailOptions } from 'nodemailer'
import { describe, expect, it, vi } from 'vitest'
import { MailerService, type MailerConfig } from '../src/services/mailer.js'

const config: MailerConfig = {
  SMTP_HOST: 'smtp.test.invalid',
  SMTP_PORT: 587,
  SMTP_SECURE: false,
  SMTP_USER: 'mailer-user',
  SMTP_PASSWORD: 'mailer-password-test-only',
  SMTP_FROM: 'KALIKE <no-reply@kalike.test>',
  CLIENT_BASE_URL: 'https://kalike.test',
  CONTACT_TO: 'team@kalike.test',
}

describe('MailerService', () => {
  it('creates branded reset email content with the configured client URL and no raw token outside the link', async () => {
    const messages: SendMailOptions[] = []
    const sendMail = vi.fn(async (message: SendMailOptions) => { messages.push(message); return { accepted: ['student@kalike.test'] } })
    const mailer = new MailerService(config, () => ({ sendMail }))
    const token = 'one-time-token-value'

    await mailer.sendPasswordResetEmail('student@kalike.test', token)

    expect(mailer.isConfigured()).toBe(true)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({
      from: config.SMTP_FROM,
      to: 'student@kalike.test',
      subject: 'Reset your KALIKE password',
    })
    expect(messages[0]?.text).toContain(`https://kalike.test/reset-password?token=${token}`)
    expect(messages[0]?.html).toContain('KALIKE')
    expect(messages[0]?.html).toContain(`href="https://kalike.test/reset-password?token=${token}"`)
  })

  it('sends contact mail from SMTP_FROM to CONTACT_TO, sets Reply-To, and escapes user content in HTML', async () => {
    const messages: SendMailOptions[] = []
    const sendMail = vi.fn(async (message: SendMailOptions) => { messages.push(message); return { accepted: [config.CONTACT_TO] } })
    const mailer = new MailerService(config, () => ({ sendMail }))
    const submitted = {
      name: '<Asha Rao>',
      email: 'asha@example.test',
      subject: 'Question <about roadmaps>',
      message: 'Please review this <script>alert("x")</script> message.',
    }

    await mailer.sendContactMessage(submitted)

    expect(mailer.isContactConfigured()).toBe(true)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({
      from: config.SMTP_FROM,
      to: config.CONTACT_TO,
      replyTo: { name: submitted.name, address: submitted.email },
      subject: 'KALIKE contact: Question <about roadmaps>',
    })
    expect(messages[0]?.text).toContain('<script>alert("x")</script>')
    expect(messages[0]?.html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
    expect(messages[0]?.html).not.toContain('<script>')
    expect(messages[0]?.html).toContain('KALIKE')
  })

  it('requires STARTTLS on port 587 and reports success only when SMTP accepts the configured recipient', async () => {
    let requireTls: boolean | undefined
    const mailer = new MailerService(config, (options) => {
      requireTls = options.requireTLS
      return {
        verify: vi.fn().mockResolvedValue(true),
        sendMail: vi.fn().mockResolvedValue({ accepted: [], rejected: [config.CONTACT_TO] }),
      }
    })

    await mailer.verifyConnection()
    expect(requireTls).toBe(true)
    await expect(mailer.sendContactMessage({ name: 'Asha Rao', email: 'asha@example.test', subject: 'Question', message: 'Please help with a roadmap.' }))
      .rejects.toThrow('SMTP_RECIPIENT_NOT_ACCEPTED')
  })

  it('does not report delivery when SMTP rejects a message or required email settings are absent', async () => {
    const failedMailer = new MailerService(config, () => ({ sendMail: vi.fn().mockRejectedValue(new Error('SMTP unavailable')) }))
    await expect(failedMailer.sendContactMessage({ name: 'Asha Rao', email: 'asha@example.test', subject: 'Question', message: 'Please help with a roadmap.' })).rejects.toThrow('SMTP unavailable')

    const unconfiguredMailer = new MailerService({ ...config, SMTP_HOST: undefined, SMTP_USER: undefined, SMTP_PASSWORD: undefined })
    expect(unconfiguredMailer.isConfigured()).toBe(false)
    expect(unconfiguredMailer.isContactConfigured()).toBe(false)
    await expect(unconfiguredMailer.sendPasswordResetEmail('student@kalike.test', 'token')).rejects.toThrow('SMTP_NOT_CONFIGURED')
    await expect(unconfiguredMailer.sendContactMessage({ name: 'Asha Rao', email: 'asha@example.test', subject: 'Question', message: 'Please help with a roadmap.' })).rejects.toThrow('CONTACT_EMAIL_NOT_CONFIGURED')
  })
})
