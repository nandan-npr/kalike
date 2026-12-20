import nodemailer, { type SendMailOptions } from 'nodemailer'
import { contactMailConfigured, env, smtpConfigured } from '../config/env.js'

export type ContactMessage = { name: string; email: string; subject: string; message: string }
export type MailTransport = { sendMail(message: SendMailOptions): Promise<unknown>; verify?(): Promise<unknown> }
export type MailerConfig = {
  SMTP_HOST?: string
  SMTP_PORT: number
  SMTP_SECURE: boolean
  SMTP_USER?: string
  SMTP_PASSWORD?: string
  SMTP_FROM: string
  CLIENT_BASE_URL: string
  CONTACT_TO?: string
}

type SmtpTransportOptions = {
  host: string
  port: number
  secure: boolean
  auth: { user: string; pass: string }
  connectionTimeout: number
  greetingTimeout: number
  socketTimeout: number
  requireTLS: boolean
}
type TransportFactory = (options: SmtpTransportOptions) => MailTransport

const createSmtpTransport: TransportFactory = (options) => nodemailer.createTransport(options)

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

export class MailerService {
  private readonly transporter: MailTransport | null

  constructor(private readonly config: MailerConfig, transportFactory: TransportFactory = createSmtpTransport) {
    this.transporter = config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASSWORD
      ? transportFactory({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_SECURE,
        auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
        requireTLS: config.SMTP_PORT === 587 && !config.SMTP_SECURE,
      })
      : null
  }

  isConfigured(): boolean {
    return this.transporter !== null
  }

  isContactConfigured(): boolean {
    return this.transporter !== null && Boolean(this.config.CONTACT_TO)
  }

  async verifyConnection(): Promise<void> {
    if (!this.transporter) throw new Error('SMTP_NOT_CONFIGURED')
    if (!this.transporter.verify) throw new Error('SMTP_VERIFY_UNAVAILABLE')
    await this.transporter.verify()
  }

  private async sendTo(recipient: string, message: SendMailOptions): Promise<void> {
    if (!this.transporter) throw new Error('SMTP_NOT_CONFIGURED')
    const result = await this.transporter.sendMail(message)
    const accepted = result && typeof result === 'object' && 'accepted' in result
      ? (result as { accepted?: unknown }).accepted
      : undefined
    if (!Array.isArray(accepted) || !accepted.some((address) => typeof address === 'string' && address.toLowerCase() === recipient.toLowerCase())) {
      throw new Error('SMTP_RECIPIENT_NOT_ACCEPTED')
    }
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    if (!this.transporter) throw new Error('SMTP_NOT_CONFIGURED')
    const link = new URL('/reset-password', this.config.CLIENT_BASE_URL)
    link.searchParams.set('token', token)
    const resetUrl = link.toString()
    const safeUrl = escapeHtml(resetUrl)

    await this.sendTo(email, {
      from: this.config.SMTP_FROM,
      to: email,
      subject: 'Reset your KALIKE password',
      text: `KALIKE password reset\n\nUse this one-time link within 30 minutes to reset your password:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#202027"><div style="padding:22px 26px;background:#a80910;color:#fff;border-radius:12px 12px 0 0"><strong style="font-size:24px;letter-spacing:1px">KALIKE</strong><div>ಕಲಿಕೆ · Learn. Grow. Achieve.</div></div><div style="padding:26px;border:1px solid #eee;border-top:0;border-radius:0 0 12px 12px"><h1 style="font-size:22px">Reset your password</h1><p>Use the secure, one-time link below within 30 minutes to set a new KALIKE password.</p><p><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background:#a80910;color:#fff;text-decoration:none;border-radius:8px">Reset password</a></p><p>If you did not request a reset, you can ignore this message.</p></div></div>`,
    })
  }

  async sendContactMessage(message: ContactMessage): Promise<void> {
    if (!this.transporter || !this.config.CONTACT_TO) throw new Error('CONTACT_EMAIL_NOT_CONFIGURED')
    const safeName = escapeHtml(message.name)
    const safeEmail = escapeHtml(message.email)
    const safeSubject = escapeHtml(message.subject)
    const safeMessage = escapeHtml(message.message).replace(/\r?\n/g, '<br>')
    const text = [
      'KALIKE contact form message',
      '',
      `Name: ${message.name}`,
      `Email: ${message.email}`,
      `Subject: ${message.subject}`,
      '',
      message.message,
    ].join('\n')

    await this.sendTo(this.config.CONTACT_TO, {
      from: this.config.SMTP_FROM,
      to: this.config.CONTACT_TO,
      replyTo: { name: message.name, address: message.email },
      subject: `KALIKE contact: ${message.subject}`,
      text,
      html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;color:#202027"><div style="padding:22px 26px;background:#a80910;color:#fff;border-radius:12px 12px 0 0"><strong style="font-size:24px;letter-spacing:1px">KALIKE</strong><div>ಕಲಿಕೆ · Learn. Grow. Achieve.</div></div><div style="padding:26px;border:1px solid #eee;border-top:0;border-radius:0 0 12px 12px"><h1 style="font-size:22px">Contact form message</h1><p><strong>From:</strong> ${safeName} &lt;${safeEmail}&gt;</p><p><strong>Subject:</strong> ${safeSubject}</p><div style="padding:16px;background:#faf8f5;border-radius:8px;line-height:1.6">${safeMessage}</div><p style="font-size:13px;color:#666">Reply directly to this message to contact the sender.</p></div></div>`,
    })
  }
}

const mailer = new MailerService({
  SMTP_HOST: env.SMTP_HOST,
  SMTP_PORT: env.SMTP_PORT,
  SMTP_SECURE: env.SMTP_SECURE,
  SMTP_USER: env.SMTP_USER,
  SMTP_PASSWORD: env.SMTP_PASSWORD,
  SMTP_FROM: env.SMTP_FROM,
  CLIENT_BASE_URL: env.CLIENT_BASE_URL,
  CONTACT_TO: env.CONTACT_TO,
})

export const isMailerConfigured = (): boolean => smtpConfigured && mailer.isConfigured()
export const isContactMailerConfigured = (): boolean => contactMailConfigured && mailer.isContactConfigured()
export const sendPasswordResetEmail = (email: string, token: string): Promise<void> => mailer.sendPasswordResetEmail(email, token)
export const sendContactEmail = (message: ContactMessage): Promise<void> => mailer.sendContactMessage(message)
export const verifySmtpConnection = (): Promise<void> => mailer.verifyConnection()

export function getMailConfigurationDiagnostics() {
  const fromMailbox = env.SMTP_FROM.match(/<([^<>]+)>/)?.[1]?.trim() ?? env.SMTP_FROM.trim()
  return {
    smtpConfigured: isMailerConfigured(),
    contactRecipientConfigured: Boolean(env.CONTACT_TO),
    hostIsGmail: env.SMTP_HOST?.toLowerCase() === 'smtp.gmail.com',
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    starttlsRequired: env.SMTP_PORT === 587 && !env.SMTP_SECURE,
    senderMatchesAuthenticatedUser: Boolean(env.SMTP_USER && fromMailbox.toLowerCase() === env.SMTP_USER.trim().toLowerCase()),
  }
}

export function getSmtpFailureMetadata(error: unknown) {
  const candidate = error && typeof error === 'object' ? error as Record<string, unknown> : {}
  const code = typeof candidate.code === 'string' && /^[A-Z0-9_-]{1,32}$/.test(candidate.code) ? candidate.code : undefined
  const responseCode = typeof candidate.responseCode === 'number' && Number.isInteger(candidate.responseCode) ? candidate.responseCode : undefined
  const command = typeof candidate.command === 'string' && /^[A-Z0-9 _-]{1,32}$/i.test(candidate.command) ? candidate.command : undefined
  return { ...(code ? { smtpCode: code } : {}), ...(responseCode ? { responseCode } : {}), ...(command ? { command } : {}) }
}
