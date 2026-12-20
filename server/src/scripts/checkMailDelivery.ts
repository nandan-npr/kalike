import { env } from '../config/env.js'
import {
  getMailConfigurationDiagnostics,
  getSmtpFailureMetadata,
  sendContactEmail,
  verifySmtpConnection,
} from '../services/mailer.js'

const diagnostics = getMailConfigurationDiagnostics()
console.info({ email: diagnostics }, 'KALIKE email configuration check')

if (!diagnostics.smtpConfigured) {
  console.error('SMTP delivery check stopped: SMTP host, username, or password is missing.')
  process.exitCode = 1
} else if (!env.CONTACT_TO) {
  console.error('SMTP delivery check stopped: CONTACT_TO is missing or empty. No message was sent.')
  process.exitCode = 1
} else {
  try {
    await verifySmtpConnection()
    console.info({ hostIsGmail: diagnostics.hostIsGmail, port: diagnostics.port, starttlsRequired: diagnostics.starttlsRequired }, 'SMTP connection and authentication verified')
  } catch (error) {
    console.error(getSmtpFailureMetadata(error), 'SMTP connection or authentication verification failed. No message was sent.')
    process.exitCode = 1
  }

  if (process.exitCode !== 1) {
    try {
      await sendContactEmail({
        name: 'KALIKE SMTP delivery check',
        email: env.SMTP_USER ?? '',
        subject: 'KALIKE SMTP delivery check',
        message: 'This is an authorized one-time diagnostic message to verify KALIKE contact form email delivery.',
      })
      console.info({ acceptedByProvider: true }, 'Test message accepted by the SMTP provider for CONTACT_TO')
    } catch (error) {
      console.error(getSmtpFailureMetadata(error), 'Test message delivery failed. Check the SMTP diagnostics without sharing credentials.')
      process.exitCode = 1
    }
  }
}
