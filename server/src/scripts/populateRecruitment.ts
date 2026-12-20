import mongoose from 'mongoose'
import { env } from '../config/env.js'
import { HrContact } from '../models/HrContact.js'
import { JobListing } from '../models/JobListing.js'
import { User } from '../models/User.js'
import { verifiedRecruitmentContacts, verifiedRecruitmentJobs } from '../data/recruitmentSeed.js'

const normalize = (value: unknown) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const jobKey = (job: { company: string; title: string; city?: string; district?: string; location?: string }) =>
  [normalize(job.company), normalize(job.title), normalize(job.city ?? job.location), normalize(job.district)].join('|')
const contactKey = (contact: { name: string; company: string }) => [normalize(contact.name), normalize(contact.company)].join('|')
const dryRun = process.argv.includes('--dry-run') || process.env.KALIKE_RECRUITMENT_DRY_RUN === 'true'

try {
  await mongoose.connect(env.MONGODB_URI, { dbName: 'kalike', autoIndex: false, serverSelectionTimeoutMS: 10_000 })
  if (mongoose.connection.name !== 'kalike') throw new Error('Refusing to write outside the kalike database.')

  const admin = await User.findOne({ role: 'admin', disabled: false }).select('_id').lean()
  if (!admin) throw new Error('No enabled existing admin account is available for audit fields; no records were written.')

  const [existingJobs, existingContacts] = await Promise.all([
    JobListing.find().select('company title city district location recruitmentKey').lean(),
    HrContact.find().select('name company recruitmentKey').lean(),
  ])
  const existingJobKeys = new Set(existingJobs.map((record) => record.recruitmentKey || jobKey(record)))
  const existingContactKeys = new Set(existingContacts.map((record) => record.recruitmentKey || contactKey(record)))
  const seenJobKeys = new Set<string>()
  const seenContactKeys = new Set<string>()
  let jobDuplicatesSkipped = 0
  let contactDuplicatesSkipped = 0
  const uniqueJobs = verifiedRecruitmentJobs.filter((job) => {
    const key = jobKey(job)
    if (seenJobKeys.has(key) || existingJobKeys.has(key)) { jobDuplicatesSkipped += 1; return false }
    seenJobKeys.add(key)
    return true
  })
  const uniqueContacts = verifiedRecruitmentContacts.filter((contact) => {
    const key = contactKey(contact)
    if (seenContactKeys.has(key) || existingContactKeys.has(key)) { contactDuplicatesSkipped += 1; return false }
    seenContactKeys.add(key)
    return true
  })
  const now = new Date()
  const jobs = uniqueJobs.map((seed) => ({
    ...seed,
    recruitmentKey: jobKey(seed),
    applyUrl: seed.applyUrl ?? seed.applicationUrl,
    sourceUrl: seed.sourceUrl ?? seed.source,
    sourceUrls: seed.sourceUrls ?? [seed.sourceUrl ?? seed.source],
    location: seed.location ?? `${seed.city}, ${seed.district}`,
    deadline: seed.deadline ? new Date(seed.deadline) : null,
    verificationDate: new Date(seed.verificationDate),
    createdBy: admin._id,
    updatedBy: admin._id,
  }))
  const contacts = uniqueContacts.map((seed) => ({
    ...seed,
    recruitmentKey: contactKey(seed),
    email: seed.email.toLowerCase(),
    emailType: seed.emailType ?? 'not_publicly_listed',
    phone: seed.phone || null,
    sourceUrl: seed.sourceUrl ?? seed.verificationSource,
    sourceUrls: seed.sourceUrls ?? [seed.sourceUrl ?? seed.verificationSource],
    verificationDate: new Date(seed.verificationDate ?? seed.verifiedAt),
    verifiedAt: new Date(seed.verifiedAt),
    createdBy: admin._id,
    updatedBy: admin._id,
  }))

  await Promise.all([
    ...jobs.map((record) => new JobListing(record).validate()),
    ...contacts.map((record) => new HrContact(record).validate()),
  ])

  if (!dryRun) {
    await Promise.all([JobListing.createIndexes(), HrContact.createIndexes()])
  }

  const [jobResult, contactResult] = dryRun ? [{ upsertedCount: 0, matchedCount: 0 }, { upsertedCount: 0, matchedCount: 0 }] : await Promise.all([
    JobListing.bulkWrite(jobs.map((record) => ({
      updateOne: { filter: { recruitmentKey: record.recruitmentKey }, update: { $setOnInsert: record }, upsert: true },
    })), { ordered: true }),
    HrContact.bulkWrite(contacts.map((record) => ({
      updateOne: { filter: { recruitmentKey: record.recruitmentKey }, update: { $setOnInsert: record }, upsert: true },
    })), { ordered: true }),
  ])

  const [jobTotal, contactTotal, visibleJobs, verifiedContacts, duplicateJobUrls, duplicateContactEmails] = await Promise.all([
    JobListing.countDocuments(),
    HrContact.countDocuments(),
    JobListing.countDocuments({ status: 'active', published: true, verificationDate: { $ne: null }, $or: [{ deadline: null }, { deadline: { $gt: now } }] }),
    HrContact.countDocuments({ verifiedAt: { $ne: null } }),
    JobListing.aggregate([{ $group: { _id: '$applicationUrl', count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }, { $count: 'count' }]),
    HrContact.aggregate([{ $group: { _id: '$email', count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }, { $count: 'count' }]),
  ])

  console.info(JSON.stringify({
    database: mongoose.connection.name,
    mode: dryRun ? 'dry-run' : 'import',
    jobCollection: JobListing.collection.collectionName,
    contactCollection: HrContact.collection.collectionName,
    jobSeeds: verifiedRecruitmentJobs.length,
    contactSeeds: verifiedRecruitmentContacts.length,
    duplicateJobsSkipped: jobDuplicatesSkipped,
    duplicateContactsSkipped: contactDuplicatesSkipped,
    jobsPlanned: jobs.length,
    contactsPlanned: contacts.length,
    jobsInserted: jobResult.upsertedCount,
    jobsAlreadyPresent: jobResult.matchedCount,
    contactsInserted: contactResult.upsertedCount,
    contactsAlreadyPresent: contactResult.matchedCount,
    jobsTotal: jobTotal,
    contactsTotal: contactTotal,
    activePublishedVerifiedJobs: visibleJobs,
    verifiedContacts,
    duplicateApplicationUrlGroups: duplicateJobUrls[0]?.count ?? 0,
    duplicateContactEmailGroups: duplicateContactEmails[0]?.count ?? 0,
  }))
} catch (error) {
  console.error(JSON.stringify({ populationFailed: true, reason: error instanceof Error ? error.name : 'Error' }))
  process.exitCode = 1
} finally {
  await mongoose.disconnect().catch(() => undefined)
}
