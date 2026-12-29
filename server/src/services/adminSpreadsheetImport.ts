import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { z } from 'zod'
import { HttpError } from '../http/errors.js'
import { JobListing } from '../models/JobListing.js'
import { HrContact } from '../models/HrContact.js'
import { EmployeeReferral } from '../models/EmployeeReferral.js'

export type ImportEntity='jobs'|'hr'|'referrals'
export type JobImport={company:string;title:string;description:string;eligibility:string;requiredSkills:string[];district:string;city:string;industry:string;experience:string;employmentType:'Internship'|'Apprenticeship'|'Full-time'|'Not specified';salary:string|null;deadline:Date|null;applicationUrl:string;source:string;location:string}
export type HrEmailType='individual_professional'|'public_professional_email'|'official_named_contact'|'public_hr_contact'|'shared_company_hr_mailbox'|'shared_company_recruitment_mailbox'|'not_publicly_listed'
export type HrImport={name:string;company:string;phone:string|null;email:string;district:string;verificationSource:string;emailType:HrEmailType;location:string;linkedinUrl:string|null;verificationNote:string}
export type ReferralImport={name:string;company:string;designation:string;totalExperience:number;companyExperience:number;location:string;email:string;linkedinUrl:string|null;skills:string[]}
type ImportData=JobImport|HrImport|ReferralImport
type ParsedRow={sheet:string;row:number;data?:ImportData;status:'ready'|'invalid'|'duplicate';message:string;display:Record<string,string>}
type SheetReport={name:string;headerRow:number;detectedColumns:string[];missingColumns:string[];examinedRows:number}
export type AdminSpreadsheetImport={entity:ImportEntity;fileName:string;rows:ParsedRow[];sheets:SheetReport[];summary:{totalRows:number;ready:number;invalid:number;duplicates:number}}
export type ImportPreview=Omit<AdminSpreadsheetImport,'rows'>&{previewRows:Array<{sheet:string;row:number;status:'ready'|'invalid'|'duplicate';message:string;display:Record<string,string>}>}

const MAX_FILE_BYTES=5*1024*1024
const MAX_ROWS=500
const MAX_SHEETS=20
const MAX_COLUMNS=80
const aliases:Record<ImportEntity,Record<string,string[]>>={
 jobs:{
  company:['company','companyname','employer','employername','organization','organisation','organizationname','organisationname'],
  title:['title','jobtitle','role','jobrole','position','designation','vacancy','post','postname','positiontitle'],
  description:['description','jobdescription','responsibilities','summary','details','jobdetails','responsibility'],
  eligibility:['eligibility','qualification','qualifications','eligibilitycriteria','requirements'],
  requiredSkills:['skills','requiredskills','keyskills','technologies','techstack','skillset'],
  district:['district','districtname','state','region','jobdistrict','locationdistrict'],
  city:['city','cityname','town','jobcity','locationcity','workcity'],
  location:['location','joblocation','worklocation','workplace','jobplace','workplaceaddress'],
  industry:['industry','sector','domain','businesssector','industrytype'],
  experience:['experience','experiencelevel','requiredexperience','yearsofexperience','experienceyears','exp','workexperience'],
  employmentType:['type','employmenttype','jobtype','worktype','employment','opportunitytype','jobcategory'],
  salary:['salary','ctc','pay','compensation','stipend','salaryrange','payrange'],
  deadline:['deadline','applicationdeadline','lastdate','lastdateofapplication','applybefore','closingdate'],
  applicationUrl:['applicationurl','applyurl','applylink','applicationlink','joburl','joblink','careersurl','careerlink','originalurl','applynow','applicationwebsite'],
  source:['source','sourceurl','verificationurl','sourcepage','officialsource','sourcewebsite','postingurl','sourcelink'],
 },
 hr:{
  name:['name','fullname','hrname','contactname','contactperson','personname','professionalname','employeename','recruitername'],
  company:['company','companyname','employer','employername','organization','organisation','organizationname','organisationname'],
  phone:['phone','phonenumber','mobile','mobilenumber','contactnumber','telephone','whatsapp'],
  email:['email','emailaddress','professionalemail','workemail','officialemail','hrmail','contactemail','emailid'],
  district:['district','districtname','state','region','citydistrict'],
  verificationSource:['verificationsource','source','sourceurl','sourcepage','publicsource','publicsourceurl','officialsource','profileurl','publicprofileurl','evidenceurl','proofurl','verificationurl'],
  emailType:['emailtype','contacttype','emailcategory'],
  location:['location','city','worklocation','officeaddress','place'],
  linkedinUrl:['linkedin','linkedinurl','linkedinprofile','profilelinkedin'],
  verificationNote:['verificationnote','notes','remarks','evidence','comment'],
 },
 referrals:{
  name:['name','fullname','employeename','personname','professionalname','contactname'],
  company:['company','companyname','employer','employername','organization','organisation','organizationname'],
  designation:['designation','jobtitle','currentrole','currentdesignation','role','position','title'],
  totalExperience:['totalexperience','totalyearsofexperience','totalexp','experienceyears','yearsofexperience','overallworkexperience','totalworkexperience'],
  companyExperience:['companyexperience','experienceatcompany','yearsincompany','companytenure','tenureatcompany','currentcompanyexperience','yearsatcompany'],
  location:['location','city','worklocation','currentlocation','place'],
  email:['email','emailaddress','professionalemail','workemail','officialemail','contactemail','emailid'],
  linkedinUrl:['linkedin','linkedinurl','linkedinprofile','profilelinkedin'],
  skills:['skills','keyskills','skillset','technologies','techstack'],
 },
}
const requiredHeaders:Record<ImportEntity,string[]>={jobs:['company','title','description','applicationUrl'],hr:['name','company','email','verificationSource'],referrals:['name','company','designation','totalExperience','companyExperience','location','email']}
const jobSchema=z.object({
 company:z.string().trim().min(2).max(180),title:z.string().trim().min(2).max(180),description:z.string().trim().min(10).max(12000),
 eligibility:z.string().trim().max(4000),requiredSkills:z.array(z.string().trim().min(1).max(80)).max(60),
 district:z.string().trim().min(2).max(120),city:z.string().trim().min(2).max(120),industry:z.string().trim().min(2).max(120),
 experience:z.string().trim().min(2).max(80),employmentType:z.enum(['Internship','Apprenticeship','Full-time','Not specified']),
 salary:z.string().trim().max(120).nullable(),deadline:z.date().nullable(),
 applicationUrl:z.url().refine(value=>value.startsWith('https://')),source:z.url().refine(value=>value.startsWith('https://')),
 location:z.string().trim().max(200),
})
const hrSchema=z.object({
 name:z.string().trim().min(2).max(140),company:z.string().trim().min(2).max(180),
 phone:z.string().trim().max(32).nullable(),email:z.email().transform(value=>value.toLowerCase().trim()),
 district:z.string().trim().max(120),verificationSource:z.url().refine(value=>value.startsWith('https://')),
 emailType:z.enum(['individual_professional','public_professional_email','official_named_contact','public_hr_contact','shared_company_hr_mailbox','shared_company_recruitment_mailbox','not_publicly_listed']),
 location:z.string().trim().max(200),linkedinUrl:z.union([z.literal(''),z.url().refine(value=>value.startsWith('https://'))]).nullable(),
 verificationNote:z.string().trim().max(2000),
})
const referralSchema=z.object({
 name:z.string().trim().min(2).max(140),company:z.string().trim().min(2).max(180),designation:z.string().trim().min(2).max(160),
 totalExperience:z.number().min(0).max(80),companyExperience:z.number().min(0).max(80),location:z.string().trim().min(2).max(200),
 email:z.email().transform(value=>value.toLowerCase().trim()),linkedinUrl:z.union([z.literal(''),z.url().refine(value=>value.startsWith('https://'))]).nullable(),
 skills:z.array(z.string().trim().min(1).max(80)).max(60),
}).refine(value=>value.companyExperience<=value.totalExperience,'Experience at the current company cannot exceed total experience.')

function normalizeHeader(value:string):string{return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')}
function normalizeText(value:string):string{return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ')}
function escapeRegExp(value:string):string{return value.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&')}
function getCellText(cell:ExcelJS.Cell):string{
 const value=cell.value
 if(value===null||value===undefined)return ''
 if(value instanceof Date)return value.toISOString()
 if(typeof value==='object'){
  if('hyperlink' in value&&typeof value.hyperlink==='string')return value.hyperlink.trim()
  if('text' in value&&typeof value.text==='string')return value.text.trim()
  if('richText' in value&&Array.isArray(value.richText))return value.richText.map(item=>item.text).join('').trim()
  if('result' in value&&value.result!==null&&value.result!==undefined)return String(value.result).trim()
 }
 return cell.text?.trim()||String(value).trim()
}
function getDate(cell:ExcelJS.Cell|undefined):Date|null{
 if(!cell||cell.value===null||cell.value===undefined||cell.value==='')return null
 const value=cell.value
 if(value instanceof Date)return Number.isNaN(value.getTime())?null:value
 if(typeof value==='number'&&Number.isFinite(value))return new Date(Date.UTC(1899,11,30)+value*86400000)
 const date=new Date(getCellText(cell))
 return Number.isNaN(date.getTime())?null:date
}
function splitList(value:string):string[]{return [...new Set(value.split(/[,;|\n]+/).map(item=>item.trim()).filter(Boolean))].slice(0,60)}
function parseExperience(value:string):number{const match=value.replace(/,/g,'').match(/\d+(?:\.\d+)?/);return match?Number(match[0]):Number.NaN}
function parseEmploymentType(value:string):JobImport['employmentType']{
 const normalized=normalizeText(value)
 if(['intern','internship','internships'].includes(normalized))return 'Internship'
 if(['apprentice','apprenticeship','apprenticeships'].includes(normalized))return 'Apprenticeship'
 if(['full time','fulltime','permanent','regular'].includes(normalized))return 'Full-time'
 return 'Not specified'
}
function parseEmailType(value:string):HrImport['emailType']{
 const values:Record<string,HrImport['emailType']>={
  individualprofessional:'individual_professional',publicprofessionalemail:'public_professional_email',
  officialnamedcontact:'official_named_contact',publichrcontact:'public_hr_contact',
  sharedcompanyhrmailbox:'shared_company_hr_mailbox',sharedcompanyrecruitmentmailbox:'shared_company_recruitment_mailbox',
  notpubliclylisted:'not_publicly_listed',
 }
 return values[normalizeHeader(value)]??'not_publicly_listed'
}
function fieldColumns(entity:ImportEntity,headers:Map<number,string>):Record<string,number>{
 const result:Record<string,number>={}
 for(const [column,header] of headers){
  const normalized=normalizeHeader(header).replace(/required$/,'').replace(/^required/,'')
  for(const [field,names] of Object.entries(aliases[entity])){
   if(result[field]===undefined&&names.some(alias=>normalizeHeader(alias)===normalized)){result[field]=column;break}
  }
 }
 return result
}
function findHeader(sheet:ExcelJS.Worksheet,entity:ImportEntity):{row:number;columns:Record<string,number>}|null{
 let best:{row:number;columns:Record<string,number>;score:number}|null=null
 for(let rowNumber=1;rowNumber<=Math.min(12,sheet.rowCount);rowNumber++){
  const headers=new Map<number,string>()
  sheet.getRow(rowNumber).eachCell({includeEmpty:false},(cell,column)=>{const value=getCellText(cell);if(value)headers.set(column,value)})
  if(!headers.size)continue
  const columns=fieldColumns(entity,headers)
  const score=Object.keys(columns).length
  if(score>=(entity==='referrals'?5:3)&&(!best||score>best.score))best={row:rowNumber,columns,score}
 }
 return best?{row:best.row,columns:best.columns}:null
}
function valueAt(row:ExcelJS.Row,columns:Record<string,number>,field:string):string{
 const column=columns[field]
 return column===undefined?'':getCellText(row.getCell(column))
}
function parseRow(entity:ImportEntity,row:ExcelJS.Row,columns:Record<string,number>){
 let candidate:unknown
 let display:Record<string,string>={}
 if(entity==='jobs'){
  const applicationUrl=valueAt(row,columns,'applicationUrl')
  const city=valueAt(row,columns,'city')||'Not specified'
  const district=valueAt(row,columns,'district')||'Not specified'
  candidate={
   company:valueAt(row,columns,'company'),title:valueAt(row,columns,'title'),description:valueAt(row,columns,'description'),
   eligibility:valueAt(row,columns,'eligibility'),requiredSkills:splitList(valueAt(row,columns,'requiredSkills')),
   district,city,industry:valueAt(row,columns,'industry')||'Not specified',experience:valueAt(row,columns,'experience')||'Not specified',
   employmentType:parseEmploymentType(valueAt(row,columns,'employmentType')),salary:valueAt(row,columns,'salary')||null,
   deadline:getDate(columns.deadline===undefined?undefined:row.getCell(columns.deadline)),
   applicationUrl,source:valueAt(row,columns,'source')||applicationUrl,
   location:valueAt(row,columns,'location')||[city,district].filter(item=>item!=='Not specified').join(', '),
  }
  const item=candidate as JobImport
  display={company:item.company,title:item.title,city:item.city,district:item.district,applicationUrl:item.applicationUrl}
 }else if(entity==='hr'){
  candidate={
   name:valueAt(row,columns,'name'),company:valueAt(row,columns,'company'),phone:valueAt(row,columns,'phone')||null,
   email:valueAt(row,columns,'email'),district:valueAt(row,columns,'district'),
   verificationSource:valueAt(row,columns,'verificationSource'),emailType:parseEmailType(valueAt(row,columns,'emailType')),
   location:valueAt(row,columns,'location'),linkedinUrl:valueAt(row,columns,'linkedinUrl')||null,
   verificationNote:valueAt(row,columns,'verificationNote'),
  }
  const item=candidate as HrImport
  display={name:item.name,company:item.company,email:item.email,verificationSource:item.verificationSource}
 }else{
  candidate={
   name:valueAt(row,columns,'name'),company:valueAt(row,columns,'company'),designation:valueAt(row,columns,'designation'),
   totalExperience:parseExperience(valueAt(row,columns,'totalExperience')),companyExperience:parseExperience(valueAt(row,columns,'companyExperience')),
   location:valueAt(row,columns,'location'),email:valueAt(row,columns,'email'),linkedinUrl:valueAt(row,columns,'linkedinUrl')||null,
   skills:splitList(valueAt(row,columns,'skills')),
  }
  const item=candidate as ReferralImport
  display={name:item.name,company:item.company,designation:item.designation,email:item.email,location:item.location}
 }
 const schema=entity==='jobs'?jobSchema:entity==='hr'?hrSchema:referralSchema
 const result=schema.safeParse(candidate)
 return result.success
  ?{data:result.data as ImportData,errors:[] as string[],display}
  :{errors:result.error.issues.map(issue=>(issue.path.join('.')||'row')+': '+issue.message),display}
}
function rowKey(entity:ImportEntity,data:ImportData):string{
 if(entity==='jobs'){const item=data as JobImport;return [item.company,item.title,item.city,item.district].map(normalizeText).join('|')}
 if(entity==='hr')return (data as HrImport).email.toLowerCase()
 return (data as ReferralImport).email.toLowerCase()
}
async function existingKeys(entity:ImportEntity,data:ImportData[]):Promise<Set<string>>{
 if(!data.length)return new Set()
 if(entity==='jobs'){
  const clauses=(data as JobImport[]).map(item=>({
   company:new RegExp('^'+escapeRegExp(item.company)+'$','i'),title:new RegExp('^'+escapeRegExp(item.title)+'$','i'),
   city:new RegExp('^'+escapeRegExp(item.city)+'$','i'),district:new RegExp('^'+escapeRegExp(item.district)+'$','i'),
  }))
  const found=await JobListing.find({$or:clauses}).select('company title city district').lean()
  return new Set(found.map(item=>rowKey('jobs',item as unknown as ImportData)))
 }
 const emails=data.map(item=>entity==='hr'?(item as HrImport).email:(item as ReferralImport).email)
 if(entity==='hr'){
  const found=await HrContact.find({email:{$in:emails}}).select('email').lean()
  return new Set(found.map(item=>item.email.toLowerCase()))
 }
 const found=await EmployeeReferral.find({email:{$in:emails}}).select('email').lean()
 return new Set(found.map(item=>item.email.toLowerCase()))
}
async function normalizeExcelJsTableRelationships(buffer:Buffer):Promise<Buffer>{
 const archive=await JSZip.loadAsync(buffer)
 let changed=false
 const relationshipFiles=Object.keys(archive.files).filter(path=>/^xl\/worksheets\/_rels\/[^/]+\.xml\.rels$/.test(path))
 for(const path of relationshipFiles){
  const entry=archive.file(path)
  if(!entry)continue
  const xml=await entry.async('string')
  const normalized=xml.replace(/Target="\/xl\/tables\/([^"]+)"/g,'Target="../tables/$1"')
  if(normalized!==xml){archive.file(path,normalized);changed=true}
 }
 return changed?Buffer.from(await archive.generateAsync({type:'nodebuffer',compression:'DEFLATE'})):buffer
}

export async function prepareAdminSpreadsheet(buffer:Buffer,fileName:string,entity:ImportEntity):Promise<AdminSpreadsheetImport>{
 if(buffer.length===0)throw new HttpError(400,'IMPORT_FILE_EMPTY','Choose an Excel workbook to import.')
 if(buffer.length>MAX_FILE_BYTES)throw new HttpError(413,'IMPORT_FILE_TOO_LARGE','Excel workbooks must be 5 MB or smaller.')
 if(buffer[0]!==0x50||buffer[1]!==0x4b)throw new HttpError(415,'IMPORT_XLSX_REQUIRED','Upload a modern .xlsx Excel workbook. Legacy .xls files are not supported.')
 const workbook=new ExcelJS.Workbook()
 try{const compatibleBuffer=await normalizeExcelJsTableRelationships(buffer);await workbook.xlsx.load(compatibleBuffer as unknown as Parameters<typeof workbook.xlsx.load>[0])}catch(error){console.error('Admin Excel workbook parsing failed:',error);throw new HttpError(422,'IMPORT_WORKBOOK_INVALID','KALIKE could not read this Excel workbook. Re-save it as .xlsx and try again.')}
 if(workbook.worksheets.length>MAX_SHEETS)throw new HttpError(422,'IMPORT_TOO_MANY_SHEETS','A workbook can contain at most '+MAX_SHEETS+' worksheets.')
 const rows:ParsedRow[]=[]
 const sheets:SheetReport[]=[]
 for(const sheet of workbook.worksheets){
  if(sheet.state!=='visible')continue
  if(sheet.columnCount>MAX_COLUMNS)throw new HttpError(422,'IMPORT_TOO_MANY_COLUMNS','Worksheet "'+sheet.name+'" contains too many columns.')
  const header=findHeader(sheet,entity)
  if(!header)continue
  const missingColumns=requiredHeaders[entity].filter(field=>header.columns[field]===undefined)
  sheets.push({name:sheet.name,headerRow:header.row,detectedColumns:Object.keys(header.columns),missingColumns,examinedRows:Math.max(0,Math.min(sheet.rowCount,header.row+MAX_ROWS)-header.row)})
  for(let rowNumber=header.row+1;rowNumber<=Math.min(sheet.rowCount,header.row+MAX_ROWS);rowNumber++){
   const row=sheet.getRow(rowNumber)
   let hasValues=false
   row.eachCell({includeEmpty:false},cell=>{if(getCellText(cell))hasValues=true})
   if(!hasValues)continue
   if(missingColumns.length){
    rows.push({sheet:sheet.name,row:rowNumber,status:'invalid',message:'Missing required columns: '+missingColumns.join(', ')+'.',display:{}})
    continue
   }
   const parsed=parseRow(entity,row,header.columns)
   if(!parsed.data){rows.push({sheet:sheet.name,row:rowNumber,status:'invalid',message:parsed.errors.join('; '),display:parsed.display});continue}
   rows.push({sheet:sheet.name,row:rowNumber,status:'ready',message:'Ready to import.',data:parsed.data,display:parsed.display})
  }
 }
 if(!sheets.length)throw new HttpError(422,'IMPORT_HEADERS_NOT_FOUND','No visible worksheet contained enough recognizable '+(entity==='jobs'?'job':entity==='hr'?'HR contact':'employee referral')+' columns. Column order and worksheet names can vary, but the required fields must be present.')
 const seen=new Set<string>()
 const candidates:ImportData[]=[]
 for(const item of rows){
  if(item.status!=='ready'||!item.data)continue
  const key=rowKey(entity,item.data)
  if(seen.has(key)){item.status='duplicate';item.message='Duplicate row in this workbook.'}
  else{seen.add(key);candidates.push(item.data)}
 }
 const existing=await existingKeys(entity,candidates)
 for(const item of rows){
  if(item.status==='ready'&&item.data&&existing.has(rowKey(entity,item.data))){item.status='duplicate';item.message='A matching record already exists in KALIKE.'}
 }
 return {
  entity,fileName,rows,sheets,
  summary:{
   totalRows:rows.length,
   ready:rows.filter(item=>item.status==='ready').length,
   invalid:rows.filter(item=>item.status==='invalid').length,
   duplicates:rows.filter(item=>item.status==='duplicate').length,
  },
 }
}
export function toImportPreview(result:AdminSpreadsheetImport):ImportPreview{
 return {
  entity:result.entity,fileName:result.fileName,sheets:result.sheets,summary:result.summary,
  previewRows:result.rows.slice(0,40).map(({sheet,row,status,message,display})=>({sheet,row,status,message,display})),
 }
}
