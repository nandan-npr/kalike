import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import request from 'supertest'
import app from '../src/app.js'
import { User } from '../src/models/User.js'
import { hashPassword } from '../src/services/passwords.js'
import { JobListing } from '../src/models/JobListing.js'
import { HrContact } from '../src/models/HrContact.js'
import { EmployeeReferral } from '../src/models/EmployeeReferral.js'

async function makeAdmin(){
 const email='spreadsheet-admin@example.test'
 await User.create({fullName:'KALIKE Admin',email,mobile:'',passwordHash:await hashPassword('admin-pass-2026'),role:'admin'})
 const agent=request.agent(app)
 await agent.post('/api/v1/auth/admin/login').send({email,password:'admin-pass-2026'}).expect(200)
 return agent
}
async function workbook(sheetName:string,headers:string[],rows:Array<Array<string|number>>){
 const file=new ExcelJS.Workbook()
 const sheet=file.addWorksheet(sheetName)
 sheet.addRow(headers)
 rows.forEach(row=>sheet.addRow(row))
 return Buffer.from(await file.xlsx.writeBuffer())
}
describe('Admin Excel imports',()=>{
 it('previews OpenPyXL-style workbooks that use absolute table relationship paths',async()=>{
  const admin=await makeAdmin()
  const file=new ExcelJS.Workbook()
  const sheet=file.addWorksheet('Jobs Export')
  sheet.addTable({
   name:'JobsTable',
   ref:'A1',
   headerRow:true,
   columns:[{name:'Company'},{name:'Job Title'},{name:'Description'},{name:'Application URL'}],
   rows:[['OpenPyXL Example Ltd','Junior Developer','Build and maintain web applications for internal users.','https://example.test/careers/junior-developer']],
  })
  const generated=Buffer.from(await file.xlsx.writeBuffer())
  const archive=await JSZip.loadAsync(generated)
  const relPath='xl/worksheets/_rels/sheet1.xml.rels'
  const relFile=archive.file(relPath)
  expect(relFile).not.toBeNull()
  const relXml=await relFile!.async('string')
  expect(relXml).toContain('Target="../tables/table1.xml"')
  archive.file(relPath,relXml.replace('Target="../tables/table1.xml"','Target="/xl/tables/table1.xml"'))
  const openPyxlStyle=Buffer.from(await archive.generateAsync({type:'nodebuffer'}))
  const preview=await admin.post('/api/v1/imports/jobs/preview').attach('file',openPyxlStyle,'openpyxl-export.xlsx').expect(200)
  expect(preview.body.data.summary).toEqual({totalRows:1,ready:1,invalid:0,duplicates:0})
 })
 it('imports jobs from a differently named worksheet and flexible headings without publishing them',async()=>{
  const admin=await makeAdmin()
  const buffer=await workbook('Vacancy Dump',['Employer Name','Job Role','Summary','City','District','Job Link','Closing Date'],[
   ['Example Systems','Frontend Engineer','Build and maintain customer-facing web applications.','Mysuru','Mysuru','https://example.test/jobs/frontend','2027-03-31'],
  ])
  const preview=await admin.post('/api/v1/imports/jobs/preview').attach('file',buffer,'vacancy-export.xlsx').expect(200)
  expect(preview.body.data.summary).toEqual({totalRows:1,ready:1,invalid:0,duplicates:0})
  await admin.post('/api/v1/imports/jobs/commit').attach('file',buffer,'vacancy-export.xlsx').expect(200)
  const record=await JobListing.findOne({company:'Example Systems'}).lean()
  expect(record?.published).toBe(false)
  expect(record?.verificationDate).toBeNull()
  expect(record?.applicationUrl).toBe('https://example.test/jobs/frontend')
 })
 it('validates HR contacts and imports them as unverified',async()=>{
  const admin=await makeAdmin()
  const buffer=await workbook('Contacts',['Full Name','Employer','Email Address','Public Source URL'],[
   ['Asha Rao','Example Systems','asha@example.test','https://example.test/team'],
   ['Invalid Person','Example Systems','not-an-email','https://example.test/team'],
  ])
  const preview=await admin.post('/api/v1/imports/hr/preview').attach('file',buffer,'contacts.xlsx').expect(200)
  expect(preview.body.data.summary).toEqual({totalRows:2,ready:1,invalid:1,duplicates:0})
  await admin.post('/api/v1/imports/hr/commit').attach('file',buffer,'contacts.xlsx').expect(200)
  const record=await HrContact.findOne({email:'asha@example.test'}).lean()
  expect(record?.verifiedAt).toBeNull()
 })
 it('never assumes employee referral consent, verification or availability',async()=>{
  const admin=await makeAdmin()
  const buffer=await workbook('Employee Directory',['Employee Name','Organization','Current Role','Total Years of Experience','Years at Company','Current Location','Professional Email'],[
   ['Ravi Kumar','Example Systems','Software Engineer',5,2,'Bengaluru','ravi@example.test'],
  ])
  await admin.post('/api/v1/imports/referrals/commit').attach('file',buffer,'employee-directory.xlsx').expect(200)
  const record=await EmployeeReferral.findOne({email:'ravi@example.test'}).lean()
  expect(record?.consentConfirmed).toBe(false)
  expect(record?.verified).toBe(false)
  expect(record?.availability).toBe('unavailable')
 })
 it('requires an admin and skips duplicate rows from the same workbook',async()=>{
  const admin=await makeAdmin()
  const studentEmail='spreadsheet-student@example.test'
  await User.create({fullName:'KALIKE Student',email:studentEmail,mobile:'',passwordHash:await hashPassword('student-pass-2026'),role:'student'})
  const student=request.agent(app)
  await student.post('/api/v1/auth/login').send({email:studentEmail,password:'student-pass-2026'}).expect(200)
  const buffer=await workbook('Data',['Name','Company','Email','Verification Source'],[
   ['Asha Rao','Example Systems','asha@example.test','https://example.test/team'],
   ['Asha Rao','Example Systems','asha@example.test','https://example.test/team'],
  ])
  await student.post('/api/v1/imports/hr/preview').attach('file',buffer,'contacts.xlsx').expect(403)
  const preview=await admin.post('/api/v1/imports/hr/preview').attach('file',buffer,'contacts.xlsx').expect(200)
  expect(preview.body.data.summary.duplicates).toBe(1)
  await admin.post('/api/v1/imports/hr/commit').attach('file',buffer,'contacts.xlsx').expect(200)
  expect(await HrContact.countDocuments()).toBe(1)
 })
})
