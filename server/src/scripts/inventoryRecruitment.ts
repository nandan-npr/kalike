import mongoose from 'mongoose'
import { env } from '../config/env.js'
import { HrContact } from '../models/HrContact.js'
import { JobListing } from '../models/JobListing.js'
import { User } from '../models/User.js'
import { validatedRecruitmentContacts, validatedRecruitmentJobs } from '../data/recruitmentSeed.js'

const duplicateCount = (keys: string[]) => {
  const seen = new Set<string>()
  let duplicates = 0
  for (const key of keys) {
    if (seen.has(key)) duplicates += 1
    else seen.add(key)
  }
  return duplicates
}
const normalize = (value: unknown) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const jobKey = (job: { company: string; title: string; city?: string; district?: string; location?: string }) =>
  [normalize(job.company), normalize(job.title), normalize(job.city ?? job.location), normalize(job.district)].join('|')
const contactKey = (contact: { name: string; company: string }) => [normalize(contact.name), normalize(contact.company)].join('|')

try {
  await mongoose.connect(env.MONGODB_URI, { dbName: 'kalike', autoIndex: false, serverSelectionTimeoutMS: 10_000 })
  if (mongoose.connection.name !== 'kalike') throw new Error('Refusing to inspect a database other than kalike.')

  const [jobs, contacts, admin] = await Promise.all([
    JobListing.find().select('company title city district location applicationUrl recruitmentKey verificationDate published status deadline').lean(),
    HrContact.find().select('company name email recruitmentKey verifiedAt').lean(),
    User.exists({ role: 'admin', disabled: false }),
  ])
  const now = new Date()
  const summary = {
    database: mongoose.connection.name,
    jobs: jobs.length,
    activePublishedVerifiedJobs: jobs.filter((job) => job.status === 'active' && job.published && job.verificationDate && (!job.deadline || job.deadline > now)).length,
    hrContacts: contacts.length,
    verifiedHrContacts: contacts.filter((contact) => Boolean(contact.verifiedAt)).length,
    existingAdminAvailable: Boolean(admin),
    duplicateJobApplicationUrls: duplicateCount(jobs.map((job) => String(job.applicationUrl ?? '').trim().toLowerCase()).filter(Boolean)),
    duplicateJobCompanyTitleLocationKeys: duplicateCount(jobs.map((job) => job.recruitmentKey || jobKey(job))),
    duplicateHrEmails: duplicateCount(contacts.map((contact) => String(contact.email ?? '').trim().toLowerCase()).filter(Boolean)),
    duplicateHrNameCompanyKeys: duplicateCount(contacts.map((contact) => contact.recruitmentKey || contactKey(contact))),
    validatedBatchJobsPresent: validatedRecruitmentJobs.filter((seed) => jobs.some((job) => (job.recruitmentKey || jobKey(job)) === jobKey(seed))).length,
    validatedBatchContactsPresent: validatedRecruitmentContacts.filter((seed) => contacts.some((contact) => (contact.recruitmentKey || contactKey(contact)) === contactKey(seed))).length,
  }
  console.info(JSON.stringify(summary))
} catch (error) {
  console.error(JSON.stringify({ inventoryFailed: true, reason: error instanceof Error ? error.name : 'Error' }))
  process.exitCode = 1
} finally {
  await mongoose.disconnect().catch(() => undefined)
}
