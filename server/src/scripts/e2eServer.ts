import { MongoMemoryServer } from 'mongodb-memory-server'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

process.env.NODE_ENV='test'
process.env.PORT='3301'
process.env.JWT_ACCESS_SECRET='isolated-e2e-access-secret-0123456789-abcdef'
process.env.JWT_REFRESH_SECRET='isolated-e2e-refresh-secret-9876543210-fedcba'
process.env.FRONTEND_ORIGIN='http://127.0.0.1:5174,http://localhost:5174'
process.env.CLIENT_BASE_URL='http://127.0.0.1:5174'
process.env.PRIVATE_UPLOAD_DIR=join(tmpdir(),`kalike-e2e-uploads-${process.pid}`)
process.env.SMTP_FROM='KALIKE <test@example.invalid>'
process.env.SMTP_HOST=''
process.env.SMTP_USER=''
process.env.SMTP_PASSWORD=''
process.env.CONTACT_TO=''

const mongo=await MongoMemoryServer.create({instance:{dbName:'kalike'}})
process.env.MONGODB_URI=mongo.getUri()

await import('./seedRoadmaps.js')
const [{default:app},{connectDatabase,disconnectDatabase},{User},{hashPassword}]=await Promise.all([
  import('../app.js'),
  import('../config/database.js'),
  import('../models/User.js'),
  import('../services/passwords.js'),
])
await connectDatabase()
await User.create({fullName:'KALIKE E2E Administrator',email:'admin@e2e.kalike.test',mobile:'',passwordHash:await hashPassword('e2e-admin-pass-2026'),role:'admin'})

const server=app.listen(3301,'127.0.0.1',()=>console.info('KALIKE isolated browser-test API is ready.'))
let closing=false
async function shutdown(){
  if(closing)return
  closing=true
  server.close(async()=>{await disconnectDatabase();await mongo.stop();process.exit(0)})
  setTimeout(()=>process.exit(1),10_000).unref()
}
process.on('SIGINT',()=>void shutdown())
process.on('SIGTERM',()=>void shutdown())
