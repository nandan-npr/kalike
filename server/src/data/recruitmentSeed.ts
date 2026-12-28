import validatedRecruitmentBatch from './validatedRecruitmentBatch.json' with { type: 'json' }

export type RecruitmentJobSeed = {
  company: string
  title: string
  description: string
  eligibility: string
  requiredSkills: string[]
  district: string
  city: string
  industry: string
  experience: string
  employmentType: 'Internship' | 'Apprenticeship' | 'Full-time' | 'Not specified'
  salary: string | null
  deadline: string | null
  applicationUrl: string
  applyUrl?: string
  source: string
  sourceUrl?: string
  sourceUrls?: string[]
  verificationDate: string
  verificationNote?: string
  location?: string
  status: 'active'
  published: true
}

export type RecruitmentContactSeed = {
  name: string
  company: string
  phone: string | null
  email: string
  district: string
  verificationSource: string
  verifiedAt: string
  emailType?: 'individual_professional' | 'public_professional_email' | 'official_named_contact' | 'public_hr_contact' | 'shared_company_hr_mailbox' | 'shared_company_recruitment_mailbox' | 'not_publicly_listed'
  location?: string
  linkedinUrl?: string | null
  sourceUrl?: string
  sourceUrls?: string[]
  verificationDate?: string
  verificationNote?: string
}

const checkedAt = '2026-12-19T00:00:00.000Z'

const originalRecruitmentJobs: RecruitmentJobSeed[] = [
  {
    company: 'Soft Synergy Systems Pvt. Ltd.',
    title: 'Associate Software Engineer (ASE) – Java',
    description: 'Build and support Java web applications with senior developers. Develop REST API features with Spring Boot, work with SQL databases, debug defects, write unit tests, verify fixes with QA, use Git and participate in code reviews.',
    eligibility: 'Fresh graduates, early-career developers, or professionals returning after a career break. The employer lists 0–2 years of experience and a Computer Science, IT, related degree, or equivalent practical experience. Bring a Java project you can explain.',
    requiredSkills: ['Core Java', 'Object-oriented programming', 'SQL', 'HTTP', 'REST APIs', 'JSON', 'Git'],
    district: 'Bengaluru Urban', city: 'Bengaluru', industry: 'Technology', experience: '0–2 years',
    employmentType: 'Not specified', salary: '', deadline: null,
    applicationUrl: 'https://www.softsynergysystems.com/careers/associate-software-engineer-java/',
    source: 'https://www.softsynergysystems.com/careers/associate-software-engineer-java/',
    verificationDate: checkedAt, status: 'active', published: true,
  },
  {
    company: 'Soft Synergy Systems Pvt. Ltd.',
    title: 'Associate Software Engineer (ASE) – Python',
    description: 'Build and support Python web applications and automation with senior developers. Develop backend features and REST endpoints, write scripts, validate data and errors, debug and test application code, and collaborate with QA and developers using Git.',
    eligibility: 'Fresh graduates, early-career developers, or professionals returning after a career break. The employer lists 0–2 years of experience and a Computer Science, IT, related degree, or equivalent practical experience. Bring a Python project you can explain.',
    requiredSkills: ['Python', 'SQL', 'HTTP', 'REST APIs', 'JSON', 'Git'],
    district: 'Bengaluru Urban', city: 'Bengaluru', industry: 'Technology', experience: '0–2 years',
    employmentType: 'Not specified', salary: '', deadline: null,
    applicationUrl: 'https://www.softsynergysystems.com/careers/associate-software-engineer-python/',
    source: 'https://www.softsynergysystems.com/careers/associate-software-engineer-python/',
    verificationDate: checkedAt, status: 'active', published: true,
  },
  {
    company: 'Soft Synergy Systems Pvt. Ltd.',
    title: 'Associate Software Engineer Intern – Java',
    description: 'One-month guided Java backend internship. Build a feature or REST API with Spring Boot, connect it to a relational database, write basic SQL, test and debug the work, use Git, and present a final demonstration.',
    eligibility: 'Fresh graduates from the 2024, 2025, or 2026 batches. Basic Core Java and object-oriented programming, familiarity with SQL, and a coursework, personal, or college project to discuss.',
    requiredSkills: ['Core Java', 'Object-oriented programming', 'SQL', 'Spring Boot', 'Git', 'REST APIs'],
    district: 'Bengaluru Urban', city: 'Bengaluru', industry: 'Technology', experience: 'Fresher',
    employmentType: 'Internship', salary: '', deadline: null,
    applicationUrl: 'https://www.softsynergysystems.com/careers/associate-software-engineer-intern-java/',
    source: 'https://www.softsynergysystems.com/careers/associate-software-engineer-intern-java/',
    verificationDate: checkedAt, status: 'active', published: true,
  },
  {
    company: 'Soft Synergy Systems Pvt. Ltd.',
    title: 'Associate Software Engineer Intern – Python',
    description: 'One-month guided Python internship. Build a REST endpoint or automation script, validate inputs, handle errors, test with sample data, document the project, use Git, and present the completed work.',
    eligibility: 'Fresh graduates from the 2024, 2025, or 2026 batches. Basic Python, familiarity with SQL, JSON, or file handling, and a coursework, personal, or college project to discuss.',
    requiredSkills: ['Python', 'SQL', 'JSON', 'File handling', 'Git', 'REST APIs'],
    district: 'Bengaluru Urban', city: 'Bengaluru', industry: 'Technology', experience: 'Fresher',
    employmentType: 'Internship', salary: '', deadline: null,
    applicationUrl: 'https://www.softsynergysystems.com/careers/associate-software-engineer-intern-python/',
    source: 'https://www.softsynergysystems.com/careers/associate-software-engineer-intern-python/',
    verificationDate: checkedAt, status: 'active', published: true,
  },
  {
    company: 'Zycus',
    title: 'AI-Native Product Manager – Graduate Trainee (2026 Passouts)',
    description: 'Support AI-assisted market and user research, competitive analysis, product requirements, user stories, and acceptance criteria. Work with product, engineering, design, and QA teams on AI-enabled enterprise software; track product metrics and contribute to product reviews.',
    eligibility: 'B.E./B.Tech in Computer Science, IT, or Engineering; graduating in 2026. At least 80% or equivalent CGPA in 10th, 12th, and undergraduate/postgraduate studies, with no active or prior backlogs. Interest in product management and AI-assisted product work.',
    requiredSkills: ['Product thinking', 'Market research', 'Structured problem solving', 'Communication', 'REST APIs', 'SaaS', 'Excel', 'SQL', 'AI tools'],
    district: 'Bengaluru Urban', city: 'Bengaluru', industry: 'Technology', experience: '0–1 years',
    employmentType: 'Full-time', salary: '', deadline: null,
    applicationUrl: 'https://zycus.talismatic.com/jobs/JHYJLLR3R',
    source: 'https://zycus.talismatic.com/jobs/JHYJLLR3R',
    verificationDate: checkedAt, status: 'active', published: true,
  },
  {
    company: 'Volvo Group',
    title: 'Graduate Apprentice Trainee',
    description: 'NATS graduate apprenticeship supporting engineering design and development. Assist with CAD models, drawings, and documentation; contribute to product and process improvements; join technical reviews and data analysis; and support engineering and manufacturing operations under guidance.',
    eligibility: 'Fresh B.E./B.Tech graduates in Automobile or Mechanical Engineering from the 2024, 2025, or 2026 batches. National Apprenticeship Training Scheme (NATS). The employer lists CAD tools, MS Office, and analytical and teamwork skills as relevant.',
    requiredSkills: ['Automobile engineering', 'Mechanical engineering', 'Creo', 'SolidWorks', 'CATIA', 'MS Office', 'Analytical skills', 'Teamwork'],
    district: 'Bengaluru Rural', city: 'Bengaluru (PIN 562122)', industry: 'Engineering', experience: 'Fresher',
    employmentType: 'Apprenticeship', salary: '', deadline: null,
    applicationUrl: 'https://jobs.volvogroup.com/job/Bangalore-Graduate-Apprentice-Trainee-562122/1380943755/',
    source: 'https://jobs.volvogroup.com/job/Bangalore-Graduate-Apprentice-Trainee-562122/1380943755/',
    verificationDate: checkedAt, status: 'active', published: true,
  },
]

const originalRecruitmentContacts: RecruitmentContactSeed[] = [
  {
    name: 'Jaya Swamy', company: 'Ricardo Elevators Private Limited', phone: '',
    email: 'jaya.swamy@ricardoelevators.com', district: 'Bengaluru Urban',
    verificationSource: 'https://in.indeed.com/viewjob?jk=49fd073ef2f877c7', verifiedAt: checkedAt,
  },
]

export const validatedRecruitmentJobs = validatedRecruitmentBatch.jobs as RecruitmentJobSeed[]
export const validatedRecruitmentContacts = validatedRecruitmentBatch.contacts as RecruitmentContactSeed[]

export const verifiedRecruitmentJobs: RecruitmentJobSeed[] = [
  ...originalRecruitmentJobs,
  ...validatedRecruitmentJobs,
]

export const verifiedRecruitmentContacts: RecruitmentContactSeed[] = [
  ...originalRecruitmentContacts,
  ...validatedRecruitmentContacts,
]
