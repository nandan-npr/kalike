import { createHash } from 'node:crypto'
import { Router } from 'express'
import { Types } from 'mongoose'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError } from '../http/errors.js'
import { StudentStudyPreference } from '../models/StudentStudyPreference.js'
import { StudentStudySession } from '../models/StudentStudySession.js'
import { createSharedRateLimitStore } from '../http/sharedRateLimitStore.js'

const router = Router()
const targetSchema = z.object({
  dailyTargetMinutes: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60), z.literal(90), z.literal(120)]),
})
const sessionSchema = z.object({
  durationSeconds: z.number().int().min(60).max(14400),
})
const idempotencyKeySchema=z.string().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/).optional()
const sessionWriteLimiter=rateLimit({windowMs:15*60*1000,limit:120,keyGenerator:(req)=>req.auth!.userId.toString(),store:createSharedRateLimitStore('study-session-writes',15*60*1000),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'STUDY_SESSION_RATE_LIMITED',message:'Too many study-session submissions. Please try again later.'}})}})

router.use(requireAuth, requireRole('student'))

function getIndiaDayBounds(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)
  const day = Number(parts.find((part) => part.type === 'day')?.value)
  const start = new Date(Date.UTC(year, month - 1, day) - 330 * 60 * 1000)
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }
}

router.get('/overview', asyncRoute(async (req, res) => {
  const studentId = new Types.ObjectId(req.auth!.userId)
  const { start, end } = getIndiaDayBounds()
  const [preference, sessions] = await Promise.all([
    StudentStudyPreference.findOne({ studentId }).lean(),
    StudentStudySession.find({ studentId, completedAt: { $gte: start, $lt: end } }).sort({ completedAt: -1 }).lean(),
  ])
  const todaySeconds = sessions.reduce((total, session) => total + session.durationSeconds, 0)
  res.json({
    data: {
      dailyTargetMinutes: preference?.dailyTargetMinutes ?? 60,
      todaySeconds,
      todayMinutes: Math.floor(todaySeconds / 60),
      todaySessions: sessions.slice(0, 8).map((session) => ({
        durationSeconds: session.durationSeconds,
        completedAt: session.completedAt.toISOString(),
      })),
    },
  })
}))

router.put('/target', asyncRoute(async (req, res) => {
  const { dailyTargetMinutes } = targetSchema.parse(req.body)
  const preference = await StudentStudyPreference.findOneAndUpdate(
    { studentId: req.auth!.userId },
    { $set: { dailyTargetMinutes } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  )
  res.json({ data: { dailyTargetMinutes: preference.dailyTargetMinutes } })
}))

router.post('/sessions', sessionWriteLimiter, asyncRoute(async (req, res) => {
  const { durationSeconds } = sessionSchema.parse(req.body)
  const idempotencyKey=idempotencyKeySchema.parse(req.get('Idempotency-Key') ?? req.body?.idempotencyKey)
  const studentId=req.auth!.userId
  const sessionId=idempotencyKey
    ?new Types.ObjectId(createHash('sha256').update(studentId.toString()).update(':').update(idempotencyKey).digest().subarray(0,12))
    :new Types.ObjectId()
  let created=true
  let session:InstanceType<typeof StudentStudySession>
  try{
    session=await StudentStudySession.create({
      _id:sessionId,
      studentId,
      durationSeconds,
      ...(idempotencyKey?{idempotencyKey}:{}),
      completedAt:new Date(),
    })
  }catch(error){
    const duplicateKey=typeof error==='object'&&error!==null&&'code' in error&&error.code===11000
    if(!idempotencyKey||!duplicateKey)throw error
    const existing=await StudentStudySession.findById(sessionId)
    if(!existing)throw error
    if(existing.durationSeconds!==durationSeconds)throw new HttpError(409,'IDEMPOTENCY_KEY_REUSED','This study-session key was already used with a different duration.')
    session=existing
    created=false
  }
  res.status(created?201:200).json({
    data: {
      durationSeconds: session.durationSeconds,
      completedAt: session.completedAt.toISOString(),
    },
  })
}))

export default router
