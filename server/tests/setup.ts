import { afterAll, afterEach, beforeAll } from 'vitest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const privateUploadDir=join(tmpdir(),`kalike-api-test-${process.pid}`)
let mongo:MongoMemoryServer

process.env.NODE_ENV='test'
process.env.PORT='3001'
process.env.MONGODB_URI='mongodb://127.0.0.1:27017/kalike-test-placeholder'
process.env.UPSTASH_REDIS_REST_URL=''
process.env.UPSTASH_REDIS_REST_TOKEN=''
process.env.JWT_ACCESS_SECRET='isolated-test-access-secret-0123456789-abcdef'
process.env.JWT_REFRESH_SECRET='isolated-test-refresh-secret-9876543210-fedcba'
process.env.FRONTEND_ORIGIN='http://localhost:5173'
process.env.CLIENT_BASE_URL='http://localhost:5173'
process.env.PRIVATE_UPLOAD_DIR=privateUploadDir
process.env.SMTP_FROM='KALIKE <test@example.invalid>'
process.env.SMTP_HOST=''
process.env.SMTP_USER=''
process.env.SMTP_PASSWORD=''
process.env.CONTACT_TO=''

beforeAll(async()=>{
  mongo=await MongoMemoryServer.create({instance:{dbName:'kalike'}})
  await mongoose.connect(mongo.getUri(),{dbName:'kalike',autoIndex:true})
  await mkdir(privateUploadDir,{recursive:true})
},240_000)

afterEach(async()=>{
  await Promise.all(Object.values(mongoose.connection.collections).map((collection)=>collection.deleteMany({})))
  await rm(privateUploadDir,{recursive:true,force:true})
  await mkdir(privateUploadDir,{recursive:true})
  const {resetLoginRateLimitsForTests}=await import('../src/http/loginRateLimits.js')
  await resetLoginRateLimitsForTests()
})

afterAll(async()=>{
  await mongoose.disconnect()
  await mongo?.stop()
  await rm(privateUploadDir,{recursive:true,force:true})
})
