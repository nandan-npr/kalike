import { env } from './config/env.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import app = require('./app.js')
import { getMailConfigurationDiagnostics, getSmtpFailureMetadata, verifySmtpConnection } from './services/mailer.js'

async function main():Promise<void>{
  await connectDatabase()
  const server=app.listen(env.PORT,'0.0.0.0',()=>console.info(`KALIKE API listening on port ${env.PORT}; database=kalike`))
  const mailDiagnostics = getMailConfigurationDiagnostics()
  console.info({ email: mailDiagnostics }, 'KALIKE email configuration')
  if (mailDiagnostics.smtpConfigured) {
    void verifySmtpConnection()
      .then(() => console.info({ hostIsGmail: mailDiagnostics.hostIsGmail, port: mailDiagnostics.port, starttlsRequired: mailDiagnostics.starttlsRequired }, 'SMTP connection and authentication verified'))
      .catch((error: unknown) => console.error({ ...getSmtpFailureMetadata(error), hostIsGmail: mailDiagnostics.hostIsGmail, port: mailDiagnostics.port }, 'SMTP connection or authentication verification failed'))
  }
  if (mailDiagnostics.hostIsGmail && !mailDiagnostics.senderMatchesAuthenticatedUser) {
    console.warn({ senderMatchesAuthenticatedUser: false }, 'Gmail SMTP_FROM differs from SMTP_USER; use the authenticated Gmail address or a verified Gmail send-as alias')
  }
  let closing=false
  async function shutdown(signal:string){
    if(closing)return
    closing=true
    console.info(`Received ${signal}; closing KALIKE API.`)
    server.close(()=>{void disconnectDatabase().then(()=>process.exit(0)).catch(()=>process.exit(1))})
    setTimeout(()=>process.exit(1),10_000).unref()
  }
  process.on('SIGINT',()=>void shutdown('SIGINT'))
  process.on('SIGTERM',()=>void shutdown('SIGTERM'))
}
void main().catch((error:unknown)=>{console.error('KALIKE API failed to start.',error);process.exitCode=1})
