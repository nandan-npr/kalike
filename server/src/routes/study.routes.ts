import { Router } from 'express'
import { Types } from 'mongoose'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute } from '../http/errors.js'
import { StudentStudyPreference } from '../models/StudentStudyPreference.js'
import { StudentStudySession } from '../models/StudentStudySession.js'

const router = Router()
const targetSchema = z.object({
  dailyTargetMinutes: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60), z.literal(90), z.literal(120)]),
})
const sessionSchema = z.object({
  durationSeconds: z.number().int().min(60).max(14400),
})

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

router.post('/sessions', asyncRoute(async (req, res) => {
  const { durationSeconds } = sessionSchema.parse(req.body)
  const session = await StudentStudySession.create({
    studentId: req.auth!.userId,
    durationSeconds,
    completedAt: new Date(),
  })
  res.status(201).json({
    data: {
      durationSeconds: session.durationSeconds,
      completedAt: session.completedAt.toISOString(),
    },
  })
}))

export default router
