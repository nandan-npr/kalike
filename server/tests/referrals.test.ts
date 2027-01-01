import './setup.js'
import { describe, expect, it } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { User } from '../src/models/User.js'
import { EmployeeReferral } from '../src/models/EmployeeReferral.js'
import { hashPassword } from '../src/services/passwords.js'
import { buildProfessionalOutreachMessage, buildReferralMailto, buildResearchDraftUrl, buildResearchGmailComposeUrl, buildResearchMailto, buildResearchNativeDraftUrl, getOutreachContactMethod, isValidOutreachEmail } from '../../src/lib/referralEmail.js'

async function makeStudent(email='referrals-student@example.test'){
  const agent=request.agent(app)
  await agent.post('/api/v1/auth/register').send({fullName:'Referral Student',email,mobile:'+91 98765 43210',collegeName:'Karnataka Institute',password:'student-pass-2026'}).expect(201)
  return agent
}

async function makeAdmin(email='referrals-admin@example.test'){
  const password='admin-pass-2026'
  await User.create({fullName:'KALIKE Admin',email,mobile:'+91 98765 43210',passwordHash:await hashPassword(password),role:'admin'})
  const agent=request.agent(app)
  await agent.post('/api/v1/auth/admin/login').send({email,password}).expect(200)
  return agent
}

const employeePayload={
  name:'Anika Rao',
  company:'Kite Software',
  designation:'Senior Software Engineer',
  totalExperience:5,
  companyExperience:2,
  location:'Bengaluru, Karnataka',
  email:'Anika.Rao@kite.example',
  linkedinUrl:'https://www.linkedin.com/in/anika-rao',
  skills:['TypeScript','React'],
  availability:'open',
  verified:true,
  lastVerifiedAt:'2026-03-15T00:00:00.000Z',
  consentConfirmed:true,
}

describe('Employee referrals API',()=>{
  it('requires student access for directory reads and admin access for management',async()=>{
    const student=await makeStudent()
    const admin=await makeAdmin()

    await request(app).get('/api/v1/referrals').expect(401)
    await student.get('/api/v1/referrals/admin').expect(403)
    await student.post('/api/v1/referrals/admin').send(employeePayload).expect(403)
    await admin.get('/api/v1/referrals').expect(403)
    await admin.get('/api/v1/referrals/admin').expect(200)
    await admin.post('/api/v1/referrals/admin').send({...employeePayload,consentConfirmed:false}).expect(422)
  })

  it('lists only consented, verified, available employees and applies server filters and pagination',async()=>{
    const student=await makeStudent('directory-student@example.test')
    const admin=await makeAdmin('directory-admin@example.test')
    await admin.post('/api/v1/referrals/admin').send(employeePayload).expect(201)
    await admin.post('/api/v1/referrals/admin').send({...employeePayload,name:'Meera Shah',email:'meera@kite.example',availability:'open',verified:true}).expect(201)
    await admin.post('/api/v1/referrals/admin').send({...employeePayload,name:'Unverified Contact',email:'unverified@kite.example',verified:false,lastVerifiedAt:null}).expect(201)
    await admin.post('/api/v1/referrals/admin').send({...employeePayload,name:'Unavailable Contact',email:'unavailable@kite.example',availability:'unavailable'}).expect(201)
    await admin.post('/api/v1/referrals/admin').send({...employeePayload,name:'No Consent Contact',email:'no-consent@kite.example',availability:'unavailable',consentConfirmed:false}).expect(201)

    const visible=await student.get('/api/v1/referrals?company=Kite').expect(200)
    expect(visible.body.data).toHaveLength(2)
    expect(visible.body.data.map((record:{name:string})=>record.name)).toEqual(['Anika Rao','Meera Shah'])
    expect(visible.body.data.every((record:{consentConfirmed:boolean;verified:boolean;availability:string})=>record.consentConfirmed&&record.verified&&record.availability==='open')).toBe(true)

    const filtered=await student.get('/api/v1/referrals?name=anika').expect(200)
    expect(filtered.body.data).toHaveLength(1)
    expect(filtered.body.data[0].email).toBe('anika.rao@kite.example')
    await student.get('/api/v1/referrals?name=ANIKA%20RA').expect(200).expect((response)=>expect(response.body.data.map((item:{name:string})=>item.name)).toEqual(['Anika Rao']))
    await student.get('/api/v1/referrals?company=kItE').expect(200).expect((response)=>expect(response.body.data).toHaveLength(2))
    await student.get('/api/v1/referrals?name=anika&company=software').expect(200).expect((response)=>expect(response.body.data).toHaveLength(1))
    await student.get('/api/v1/referrals?name=anika&company=another').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
    await student.get('/api/v1/referrals?name=&company=').expect(200).expect((response)=>expect(response.body.meta.total).toBe(2))

    const paged=await student.get('/api/v1/referrals?company=Kite&limit=1&page=2').expect(200)
    expect(paged.body.data).toHaveLength(1)
    expect(paged.body.meta).toMatchObject({page:2,limit:1,total:2,pages:2})

    const adminList=await admin.get('/api/v1/referrals/admin?availability=unavailable&consentConfirmed=false&limit=1').expect(200)
    expect(adminList.body.meta.total).toBe(1)
    expect(adminList.body.data[0].consentConfirmed).toBe(false)
  })

  it('prevents duplicate emails and removes revoked, unavailable or deleted contacts from student results',async()=>{
    const student=await makeStudent('withdrawal-student@example.test')
    const admin=await makeAdmin('withdrawal-admin@example.test')
    const created=await admin.post('/api/v1/referrals/admin').send(employeePayload).expect(201)
    const id=created.body.data.id as string
    await admin.post('/api/v1/referrals/admin').send({...employeePayload,name:'Duplicate Email',company:'Other Company'}).expect(409)
    expect(created.body.data.resume).toBeUndefined()
    await student.get('/api/v1/referrals').expect(200).expect((response)=>expect(response.body.data).toHaveLength(1))

    await admin.put(`/api/v1/referrals/admin/${id}`).send({...employeePayload,availability:'unavailable'}).expect(200)
    await student.get('/api/v1/referrals').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
    await admin.put(`/api/v1/referrals/admin/${id}`).send({...employeePayload,availability:'unavailable',consentConfirmed:false}).expect(200)
    const privateRecord=await admin.get(`/api/v1/referrals/admin/${id}`).expect(200)
    expect(privateRecord.body.data.consentConfirmed).toBe(false)
    await admin.delete(`/api/v1/referrals/admin/${id}`).expect(200)
    expect(await EmployeeReferral.countDocuments()).toBe(0)
  })

  it('builds a properly encoded email draft without adding student details or sending mail',()=>{
    const href=buildReferralMailto('anika.rao@kite.example','Anika Rao','Kite Software','Frontend Developer')
    expect(href.startsWith('mailto:')).toBe(true)
    const [recipient,query]=href.slice('mailto:'.length).split('?')
    expect(decodeURIComponent(recipient!)).toBe('anika.rao@kite.example')
    const params=new URLSearchParams(query)
    expect(params.get('subject')).toBe('Request for Referral – Frontend Developer at Kite Software')
    expect(params.get('body')).toContain('Dear Anika Rao,')
    expect(params.get('body')).toContain('working at Kite Software')
    expect(params.get('body')).toContain('opportunities for Frontend Developer')
    expect(params.get('body')).toContain('[Your Education / Current Status]')
    expect(params.get('body')).toContain('[Your Skills]')
    expect(params.get('body')).toContain('[Phone Number]')
    expect(params.get('attachment')).toBeNull()
  })

  it('builds a prefilled Gmail compose URL for normal website browsers',()=>{
    const href=buildResearchGmailComposeUrl(' meera.public@gmail.com ','Meera Shah','Northstar Labs','Frontend Engineer')
    const url=new URL(href)
    expect(url.origin+url.pathname).toBe('https://mail.google.com/mail/')
    expect(url.searchParams.get('view')).toBe('cm')
    expect(url.searchParams.get('fs')).toBe('1')
    expect(url.searchParams.get('to')).toBe('meera.public@gmail.com')
    expect(url.searchParams.get('su')).toBe('Career Guidance / Referral Inquiry – Frontend Engineer at Northstar Labs')
    expect(url.searchParams.get('body')).toContain('Dear Meera Shah,')
    expect(url.searchParams.get('body')).toContain('[Your Name]')
    expect(url.searchParams.get('body')).toContain('[Your Skills]')
  })

  it('builds a public-profile outreach draft with editable student placeholders and validates the public recipient',()=>{
    const href=buildResearchMailto('research.contact@example.test','Meera Shah','Northstar Labs','Product Designer')
    const [recipient,query]=href.slice('mailto:'.length).split('?')
    const params=new URLSearchParams(query)
    expect(recipient).toBe('research.contact@example.test')
    expect(params.get('subject')).toBe('Career Guidance / Referral Inquiry – Product Designer at Northstar Labs')
    expect(params.get('body')).toContain('public professional profile')
    expect(params.get('body')).toContain('[Your Name]')
    expect(params.get('body')).toContain('[Your Education / Current Status]')
    expect(params.get('body')).toContain('[Your Skills]')
    expect(params.get('body')).toContain('There is no obligation.')
    expect(isValidOutreachEmail('research.contact@example.test')).toBe(true)
    expect(isValidOutreachEmail('not-an-email')).toBe(false)
    const message=buildProfessionalOutreachMessage('Meera Shah','Northstar Labs','')
    expect(message).toContain('[Target Role]')
  })

  it('builds a native KALIKE draft command only inside the Android app and retains mailto for web',()=>{
    const nativeUrl=buildResearchDraftUrl(' meera.public@gmail.com ','Meera Shah','Northstar Labs','Frontend Engineer','Mozilla/5.0 Android KALIKEAndroidApp/1.0')
    expect(nativeUrl.startsWith('kalike-email://draft?')).toBe(true)
    const nativeParams=new URL(nativeUrl).searchParams
    expect(nativeParams.get('to')).toBe('meera.public@gmail.com')
    expect(nativeParams.get('subject')).toContain('Frontend Engineer')
    expect(nativeParams.get('body')).toContain('[Your Name]')
    expect(nativeParams.get('body')).toContain('[Your Skills]')

    const androidBrowserUrl=new URL(buildResearchDraftUrl('meera.public@gmail.com','Meera Shah','Northstar Labs','Frontend Engineer','Mozilla/5.0 (Linux; Android 16) Chrome/130 Mobile Safari/537.36'))
    expect(androidBrowserUrl.origin+androidBrowserUrl.pathname).toBe('https://mail.google.com/mail/')
    expect(androidBrowserUrl.searchParams.get('to')).toBe('meera.public@gmail.com')
    expect(androidBrowserUrl.searchParams.get('su')).toContain('Frontend Engineer')
    expect(androidBrowserUrl.searchParams.get('body')).toContain('[Your Name]')
    const laptopUrl=new URL(buildResearchDraftUrl('meera.public@gmail.com','Meera Shah','Northstar Labs','Frontend Engineer','Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36'))
    expect(laptopUrl.origin+androidBrowserUrl.pathname).toBe('https://mail.google.com/mail/')
    expect(laptopUrl.searchParams.get('to')).toBe('meera.public@gmail.com')
    expect(laptopUrl.searchParams.get('su')).toContain('Frontend Engineer')
    expect(laptopUrl.searchParams.get('body')).toContain('[Your Skills]')

    const directNativeUrl=buildResearchNativeDraftUrl('meera.public@gmail.com','Meera Shah','Northstar Labs','Frontend Engineer')
    expect(directNativeUrl).toBe(nativeUrl)
  })

  it('prioritizes any present public email over LinkedIn for the Draft Message action',()=>{
    expect(getOutreachContactMethod(' contact@example.test ','https://www.linkedin.com/in/contact')).toBe('email')
    expect(getOutreachContactMethod('','https://www.linkedin.com/in/contact')).toBe('linkedin')
    expect(getOutreachContactMethod(null,null)).toBe('none')
  })

})
