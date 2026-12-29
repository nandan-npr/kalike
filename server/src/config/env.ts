import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const blankToUndefined = (value: unknown) => value === '' ? undefined : value
const boolFromString = z.preprocess((value)=>value===undefined?false:value==='true'||value===true,z.boolean())

const envSchema=z.object({
  NODE_ENV:z.enum(['development','test','production']).default('development'),
  PORT:z.coerce.number().int().min(1).max(65535).default(3001),
  MONGODB_URI:z.string().min(1,'MONGODB_URI is required.'),
  MONGODB_MAX_POOL_SIZE:z.coerce.number().int().min(1).max(50).default(5),
  MONGODB_MIN_POOL_SIZE:z.coerce.number().int().min(0).max(10).default(0),
  MONGODB_WAIT_QUEUE_TIMEOUT_MS:z.coerce.number().int().min(500).max(30_000).default(2_000),
  UPSTASH_REDIS_REST_URL:z.preprocess(blankToUndefined,z.url().optional()),
  UPSTASH_REDIS_REST_TOKEN:z.preprocess(blankToUndefined,z.string().min(1).optional()),
  EMPLOYEE_LEADS_IMPORT_TARGET:z.enum(['disabled','local','staging']).default('disabled'),
  JWT_ACCESS_SECRET:z.string().min(32,'JWT_ACCESS_SECRET must be at least 32 characters.'),
  JWT_REFRESH_SECRET:z.string().min(32,'JWT_REFRESH_SECRET must be at least 32 characters.'),
  FRONTEND_ORIGIN:z.string().default('http://localhost:5173'),
  CLIENT_BASE_URL:z.string().default('http://localhost:5173'),
  PRIVATE_UPLOAD_DIR:z.string().default('./private_uploads'),
  RESUME_STORAGE:z.enum(['filesystem','vercel-blob']).default('filesystem'),
  SMTP_HOST:z.preprocess(blankToUndefined,z.string().optional()),
  SMTP_PORT:z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE:boolFromString,
  SMTP_USER:z.preprocess(blankToUndefined,z.string().optional()),
  SMTP_PASSWORD:z.preprocess(blankToUndefined,z.string().optional()),
  SMTP_FROM:z.string().default('KALIKE <no-reply@example.com>'),
  CONTACT_TO:z.preprocess(blankToUndefined,z.email().optional()),
}).superRefine((value,ctx)=>{
  if(value.MONGODB_MIN_POOL_SIZE>value.MONGODB_MAX_POOL_SIZE) ctx.addIssue({code:'custom',path:['MONGODB_MIN_POOL_SIZE'],message:'MONGODB_MIN_POOL_SIZE cannot exceed MONGODB_MAX_POOL_SIZE.'})
  if(Boolean(value.UPSTASH_REDIS_REST_URL)!==Boolean(value.UPSTASH_REDIS_REST_TOKEN)) ctx.addIssue({code:'custom',path:['UPSTASH_REDIS_REST_URL'],message:'Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN together, or leave both unset.'})
  if(Boolean(value.SMTP_HOST)!==Boolean(value.SMTP_USER&&value.SMTP_PASSWORD)) ctx.addIssue({code:'custom',path:['SMTP_HOST'],message:'Set SMTP_HOST, SMTP_USER and SMTP_PASSWORD together, or leave all unset.'})
  if(value.NODE_ENV==='production'&&/(example\.(com|invalid)|your-domain)/i.test(value.SMTP_FROM)) ctx.addIssue({code:'custom',path:['SMTP_FROM'],message:'Set SMTP_FROM to a verified sending address in production.'})
})

export const env=envSchema.parse(process.env)
export const allowedOrigins=env.FRONTEND_ORIGIN.split(',').map((value)=>value.trim()).filter(Boolean)
export const smtpConfigured=Boolean(env.SMTP_HOST&&env.SMTP_USER&&env.SMTP_PASSWORD)
export const contactMailConfigured=Boolean(smtpConfigured&&env.CONTACT_TO)
