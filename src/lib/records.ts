export type JobStatus = 'active' | 'expired' | 'closed'
export type JobRecord = {
  id: string
  company: string
  title: string
  district: string
  city: string
  industry: string
  experience: string
  type: 'Internship' | 'Apprenticeship' | 'Full-time' | 'Not specified'
  salary: string | null
  description: string
  eligibility: string
  requiredSkills: string[]
  deadline: string | null
  url: string
  applyUrl: string
  source: string
  sourceUrl: string
  sourceUrls: string[]
  location: string
  verificationNote: string
  verified: boolean
  verificationDate: string | null
  status: JobStatus
  published: boolean
}
export type HrRecord = {
  id: string
  name: string
  company: string
  phone: string | null
  email: string
  emailType: 'individual_professional' | 'public_professional_email' | 'official_named_contact' | 'public_hr_contact' | 'shared_company_hr_mailbox' | 'shared_company_recruitment_mailbox' | 'not_publicly_listed' | null
  location: string
  linkedinUrl: string | null
  sourceUrl: string
  sourceUrls: string[]
  verificationDate: string | null
  verificationNote: string
  district: string
  verified: boolean
  verificationSource: string
  verifiedAt: string | null
}
