import './setup.js'
import { describe, expect, it } from 'vitest'
import request from 'supertest'
import ExcelJS from 'exceljs'
import app from '../src/app.js'
import { User } from '../src/models/User.js'
import { EmployeeLead } from '../src/models/EmployeeLead.js'
import { EmployeeReferral } from '../src/models/EmployeeReferral.js'
import { hashPassword } from '../src/services/passwords.js'
import { parseEmployeeLeadWorkbook } from '../src/services/employeeLeadsImport.js'

const xlsxMime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const batch1Headers=['Lead ID','Employee name','Current company shown','Company segment','Publicly stated role / area','Experience evidence from public profile','Location shown','LinkedIn profile URL','Evidence note','Professional email','Employee consent','Referral availability','Verification status','KALIKE import status']
const batch2Headers=['Lead ID','Employee name','Current company shown','Company group (indicative)','Role stated in source','Location shown','Publicly visible email','Email type','Public source URL','Evidence note','Employment check','Email deliverability','Employee consent','Referral availability','KALIKE import status','Research date']

async function workbook(sheetName:string,headers:string[],dataRows:string[][]){
  const book=new ExcelJS.Workbook()
  book.addWorksheet('Instructions').addRow(['Read Me','Do not import'])
  const sheet=book.addWorksheet(sheetName)
  if(sheetName==='Public Profile Leads'){
    sheet.addRow(['KALIKE research'])
    sheet.addRow(['Private leads'])
    sheet.addRow([])
  }
  sheet.addRow(headers)
  for(const row of dataRows)sheet.addRow(row)
  return Buffer.from(await book.xlsx.writeBuffer())
}

async function batchFiles(options:{batch1Rows?:string[][];batch2Rows?:string[][]}={}){
  const batch1Row=['KAL-B1-001','Anika Rao','Kite Software','Product / technology','Software Engineer','Profile describes current role','Bengaluru, Karnataka','https://www.linkedin.com/in/anika-rao','Public profile, reconfirm current employment.','','Not obtained','Not confirmed','Not verified','DO NOT IMPORT']
  const batch2Row=['KAL-B2-001','Meera Shah','Northstar Labs','Startup / scale-up','Product Designer','Bengaluru, Karnataka','meera.public@gmail.com','Public contact address (not employer-confirmed)','https://meera.example/profile','Portfolio lists current role.','Reconfirm current employment','Not tested','Not obtained','Not confirmed','DO NOT IMPORT','2026-12-26']
  return [
    await workbook('Public Profile Leads',batch1Headers,options.batch1Rows??[batch1Row]),
    await workbook('Email Leads',batch2Headers,options.batch2Rows??[batch2Row]),
  ]
}

async function makeAdmin(email='lead-admin@example.test'){
  const password='employee-lead-admin-pass'
  await User.create({fullName:'Employee Lead Admin',email,mobile:'+91 98765 43210',passwordHash:await hashPassword(password),role:'admin'})
  const agent=request.agent(app)
  await agent.post('/api/v1/auth/admin/login').send({email,password}).expect(200)
  return agent
}

async function makeStudent(email='lead-student@example.test'){
  const agent=request.agent(app)
  await agent.post('/api/v1/auth/register').send({fullName:'Employee Lead Student',email,mobile:'+91 98765 43210',collegeName:'Karnataka Institute',password:'employee-lead-student-pass'}).expect(201)
  return agent
}

function attachPair(agent:ReturnType<typeof request.agent>,path:string,files:Buffer[]){
  let call=agent.post(path)
  files.forEach((file,index)=>{call=call.attach('files',file,{filename:`batch-${index+1}.xlsx`,contentType:xlsxMime})})
  return call
}

describe('Employee leads workbook import and APIs',()=>{
  it('parses only the named lead worksheet and keeps public email separate from consented email',async()=>{
    const files=await batchFiles()
    const parsed=await parseEmployeeLeadWorkbook(files[1]!)
    expect(parsed.batch).toBe('batch_2')
    expect(parsed.records).toHaveLength(1)
    expect(parsed.records[0]).toMatchObject({
      publicEmail:'meera.public@gmail.com',
      publicEmailType:'Public contact address (not employer-confirmed)',
      publicEmailSourceUrl:'https://meera.example/profile',
      emailVerificationStatus:'not_tested',
      researchBatch:'batch_2',
      linkedinUrl:null,
    })
    expect(parsed.records[0]?.professionalEmail).toBeUndefined()
    const batch1=await parseEmployeeLeadWorkbook(files[0]!)
    expect(batch1.records).toHaveLength(0)
    expect(batch1.invalidRows).toHaveLength(1)
  })

  it('restricts listing and imports to administrators and previews without inserting',async()=>{
    const student=await makeStudent()
    const files=await batchFiles()
    await request(app).get('/api/v1/employee-leads/admin').expect(401)
    await student.get('/api/v1/employee-leads/admin').expect(403)
    await attachPair(student,'/api/v1/employee-leads/admin/import/preview',files).expect(403)
    const admin=await makeAdmin()
    const preview=await attachPair(admin,'/api/v1/employee-leads/admin/import/preview',files).expect(200)
    expect(preview.body.data.summary).toMatchObject({totalExamined:2,ready:1,duplicate:0,invalid:1,manualReview:1,databaseChecked:true})
    expect(await EmployeeLead.countDocuments()).toBe(0)
  })

  it('imports Batch 2 alone idempotently with private initial statuses',async()=>{
    const admin=await makeAdmin('idempotent-lead-admin@example.test')
    const files=await batchFiles()
    const batch2Workbook=[files[1]!]
    const first=await attachPair(admin,'/api/v1/employee-leads/admin/import',batch2Workbook).expect(201)
    expect(first.body.data.summary).toMatchObject({totalExamined:1,imported:1,duplicate:0,invalid:0,manualReview:1})
    const second=await attachPair(admin,'/api/v1/employee-leads/admin/import',batch2Workbook).expect(201)
    expect(second.body.data.summary).toMatchObject({totalExamined:1,imported:0,duplicate:1,invalid:0,manualReview:0})
    expect(await EmployeeLead.countDocuments()).toBe(1)
    const batch2Lead=await EmployeeLead.findOne({researchBatch:'batch_2'}).lean()
    expect(batch2Lead).toMatchObject({
      emailVerificationStatus:'not_tested',
      employmentVerificationStatus:'pending',
      emailProvidedByEmployee:false,
      emailConfirmed:false,
      consentStatus:'not_obtained',
      referralAvailability:'unknown',
      studentVisible:true,
    })
    expect(batch2Lead?.professionalEmail).toBeUndefined()
    expect(await EmployeeReferral.countDocuments()).toBe(0)

    const adminUser=await User.findOne({email:'idempotent-lead-admin@example.test'}).select('_id').lean()
    await EmployeeLead.create([
      {sourceLeadId:'LEGACY-NO-EMAIL',name:'Legacy No Email',company:'Legacy Co',designation:'Engineer',experienceEvidence:'Public profile notes.',location:'Bengaluru',normalizedNameCompany:'legacy no email|legacy co',createdBy:adminUser!._id,updatedBy:adminUser!._id,studentVisible:true},
      {sourceLeadId:'LEGACY-BAD-EMAIL',name:'Legacy Bad Email',company:'Legacy Co',designation:'Engineer',experienceEvidence:'Public profile notes.',location:'Bengaluru',publicEmail:'not-an-email',normalizedPublicEmail:'not-an-email',normalizedNameCompany:'legacy bad email|legacy co',createdBy:adminUser!._id,updatedBy:adminUser!._id,studentVisible:true},
    ])
    await admin.get('/api/v1/employee-leads/admin?email=meera.public%40gmail.com&companySegment=Startup').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data[0].publicEmail).toBe('meera.public@gmail.com')
    })
    const student=await makeStudent('public-directory-student@example.test')
    await student.get('/api/v1/employee-leads?name=meera').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data[0]).toMatchObject({
        name:'Meera Shah',
        publicEmail:'meera.public@gmail.com',
        publicEmailSourceUrl:'https://meera.example/profile',
        emailVerificationStatus:'not_tested',
        referralAvailability:'unknown',
        employmentVerified:false,
      })
      expect(response.body.data[0]).not.toHaveProperty('professionalEmail')
      expect(response.body.data[0]).not.toHaveProperty('linkedinUrl')
    })
    await student.get('/api/v1/employee-leads?company=STAR').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data[0].name).toBe('Meera Shah')
    })
    await student.get('/api/v1/employee-leads?name=MEER&company=star').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data[0].name).toBe('Meera Shah')
    })
    await student.get('/api/v1/employee-leads?name=meera&company=other').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(0)
    })
    await student.get('/api/v1/employee-leads').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data.map((lead:{name:string})=>lead.name)).toEqual(['Meera Shah'])
    })
    await student.get('/api/v1/employee-leads?name=Legacy').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(0)
    })
    await student.get('/api/v1/employee-leads?name=&company=').expect(200).expect((response)=>{
      expect(response.body.meta.total).toBe(1)
      expect(response.body.data.map((lead:{name:string})=>lead.name)).toEqual(['Meera Shah'])
    })
    await student.get('/api/v1/referrals').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
  })

  it('identifies repeated names and companies for manual review instead of overwriting',async()=>{
    const admin=await makeAdmin('manual-review-admin@example.test')
    const files=await batchFiles({batch2Rows:[
      ['KAL-B2-001','Anika Rao','Kite Software','Large / MNC','Different role','Pune','another.email@gmail.com','Public contact address','https://anika.example/profile','Different source','Reconfirm','Not tested','Not obtained','Not confirmed','DO NOT IMPORT','2026-12-26'],
    ]})
    const response=await attachPair(admin,'/api/v1/employee-leads/admin/import/preview',files).expect(200)
    expect(response.body.data.summary).toMatchObject({totalExamined:2,ready:1,duplicate:0,invalid:1,manualReview:1})
  })

  it('rejects student access, invalid edits and promotion without consent; supports admin delete',async()=>{
    const admin=await makeAdmin('lead-admin-operations@example.test')
    const student=await makeStudent('lead-student-operations@example.test')
    const files=await batchFiles()
    await attachPair(admin,'/api/v1/employee-leads/admin/import',files).expect(201)
    const lead=await EmployeeLead.findOne({researchBatch:'batch_2'}).lean()
    expect(lead).not.toBeNull()
    expect(lead?.studentVisible).toBe(true)
    const id=String(lead!._id)
    await student.get('/api/v1/employee-leads/admin').expect(403)
    await student.get('/api/v1/referrals').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
    await admin.post(`/api/v1/employee-leads/admin/${id}/promote`).expect(422)
    await admin.put(`/api/v1/employee-leads/admin/${id}`).send({publicEmail:'not-an-email'}).expect(422)
    await admin.delete(`/api/v1/employee-leads/admin/${id}`).expect(200)
    expect(await EmployeeLead.findById(id)).toBeNull()
  })

  it('counts a malformed row as invalid without importing it',async()=>{
    const admin=await makeAdmin('invalid-row-admin@example.test')
    const files=await batchFiles({batch2Rows:[
      ['KAL-B2-BAD','Invalid Email','No Email Corp','Startup / scale-up','Engineer','India','bad-address','Public contact address','http://unsafe.example/profile','Invalid source','Reconfirm','Not tested','Not obtained','Not confirmed','DO NOT IMPORT','2026-12-26'],
    ]})
    const response=await attachPair(admin,'/api/v1/employee-leads/admin/import',[files[1]!]).expect(201)
    expect(response.body.data.summary).toMatchObject({totalExamined:1,imported:0,invalid:1})
    expect(await EmployeeLead.countDocuments()).toBe(0)
    expect(response.body.data.invalidRows[0]).toMatchObject({batch:'batch_2',row:2})
  })
})
