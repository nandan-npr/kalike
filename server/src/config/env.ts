import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) })

const blankToUndefined = (value: unknown) => value === '' ? undefined : value
const boolFromString = z.preprocess((value)=>value===undefined?false:value==='true'||value===true,z.boolean())

const envSchema=z.object({
  NODE_ENV:z.enum(['development','test','production']).default('development'),
  PORT:z.coerce.number().int().min(1).max(65535).default(3001),
  MONGODB_URI:z.string().min(1,'MONGODB_URI is required.'),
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
  if(Boolean(value.SMTP_HOST)!==Boolean(value.SMTP_USER&&value.SMTP_PASSWORD)) ctx.addIssue({code:'custom',path:['SMTP_HOST'],message:'Set SMTP_HOST, SMTP_USER and SMTP_PASSWORD together, or leave all unset.'})
  if(value.NODE_ENV==='production'&&/(example\.(com|invalid)|your-domain)/i.test(value.SMTP_FROM)) ctx.addIssue({code:'custom',path:['SMTP_FROM'],message:'Set SMTP_FROM to a verified sending address in production.'})
})

export const env=envSchema.parse(process.env)
export const allowedOrigins=env.FRONTEND_ORIGIN.split(',').map((value)=>value.trim()).filter(Boolean)
export const smtpConfigured=Boolean(env.SMTP_HOST&&env.SMTP_USER&&env.SMTP_PASSWORD)
export const contactMailConfigured=Boolean(smtpConfigured&&env.CONTACT_TO)
