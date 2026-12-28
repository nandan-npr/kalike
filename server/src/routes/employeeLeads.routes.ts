import { Router } from 'express'
import multer from 'multer'
import mongoose from 'mongoose'
import { z } from 'zod'
import { metric } from '@vercel/functions'
import { requireAuth, requireRole } from '../http/auth.js'
import { env } from '../config/env.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { EmployeeLead, type EmployeeLeadDocument } from '../models/EmployeeLead.js'
import { EmployeeReferral } from '../models/EmployeeReferral.js'
import {
  employeeLeadImportLimits,
  normalizeLinkedInUrl,
  normalizeNameCompany,
  parseEmployeeLeadWorkbooks,
  type ImportedEmployeeLead,
} from '../services/employeeLeadsImport.js'
import { writeAdminAudit } from '../services/audit.js'

const router=Router()
const upload=multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:employeeLeadImportLimits.fileSize,files:2,fields:0,parts:2},
  fileFilter(_req,file,callback){
    if(file.originalname.toLowerCase().endsWith('.xlsx')){callback(null,true);return}
    callback(new HttpError(415,'EMPLOYEE_LEADS_XLSX_REQUIRED','Upload .xlsx workbooks.'))
  },
})
type HydratedEmployeeLead=ReturnType<typeof EmployeeLead.hydrate>

const leadStatus=z.enum(['research_lead','contacted','qualified','rejected','promoted'])
const verificationStatus=z.enum(['pending','verified','not_current'])
const consentStatus=z.enum(['not_obtained','confirmed','withdrawn'])
const availabilityStatus=z.enum(['unknown','open','unavailable'])
const emailVerificationStatus=z.enum(['not_obtained','not_tested','verified','undeliverable'])
const researchBatch=z.enum(['batch_1','batch_2','manual'])
const nullableDate=z.union([z.literal(null),z.coerce.date()])
const nullableLinkedIn=z.union([z.literal(''),z.literal(null),z.string().url().refine((value)=>{
  try{
    const url=new URL(value)
    return url.protocol==='https:'&&(url.hostname==='linkedin.com'||url.hostname.endsWith('.linkedin.com'))&&/^\/in\/[^/]+\/?$/i.test(url.pathname)
  }catch{return false}
},'Use an HTTPS LinkedIn profile URL.')])
const emailOrEmpty=z.string().trim().toLowerCase().refine((value)=>value===''||z.email().safeParse(value).success,'Enter a valid email address.')
const httpsUrlOrEmpty=z.string().trim().refine((value)=>{
  if(!value)return true
  try{return new URL(value).protocol==='https:'}catch{return false}
},'Use an HTTPS source URL.')

const updateSchema=z.object({
  name:z.string().trim().min(2).max(140),
  company:z.string().trim().min(2).max(180),
  companySegment:z.string().trim().max(120),
  designation:z.string().trim().min(2).max(180),
  experienceEvidence:z.string().trim().max(500),
  location:z.string().trim().min(1).max(200),
  linkedinUrl:nullableLinkedIn,
  publicEmail:emailOrEmpty,
  publicEmailSourceUrl:httpsUrlOrEmpty,
  publicEmailType:z.string().trim().max(120),
  emailVerificationStatus,
  researchBatch,
  evidenceNotes:z.string().trim().max(1000),
  leadStatus,
  employmentVerificationStatus:verificationStatus,
  confirmedCompany:z.string().trim().max(180),
  confirmedDesignation:z.string().trim().max(180),
  verificationDate:nullableDate,
  confirmedTotalExperience:z.number().min(0).max(80).nullable(),
  confirmedCompanyExperience:z.number().min(0).max(80).nullable(),
  professionalEmail:emailOrEmpty,
  emailProvidedByEmployee:z.boolean(),
  emailConfirmed:z.boolean(),
  consentStatus,
  consentConfirmedAt:nullableDate,
  referralAvailability:availabilityStatus,
  studentVisible:z.boolean(),
}).superRefine((value,ctx)=>{
  if(value.publicEmail&&!value.publicEmailSourceUrl)ctx.addIssue({code:'custom',path:['publicEmailSourceUrl'],message:'A public source URL is required when a public email is stored.'})
  if(!value.publicEmail&&value.emailVerificationStatus!=='not_obtained')ctx.addIssue({code:'custom',path:['emailVerificationStatus'],message:'A lead without a public email must use the not-obtained status.'})
  if(value.publicEmail&&value.emailVerificationStatus==='not_obtained')ctx.addIssue({code:'custom',path:['emailVerificationStatus'],message:'A public email must remain unverified until independently checked.'})
  if(value.emailProvidedByEmployee&&!value.professionalEmail)ctx.addIssue({code:'custom',path:['professionalEmail'],message:'Enter the professional email provided by the employee.'})
  if(!value.emailProvidedByEmployee&&value.professionalEmail)ctx.addIssue({code:'custom',path:['emailProvidedByEmployee'],message:'Confirm that the employee provided this professional email address.'})
  if(value.emailConfirmed&&(!value.emailProvidedByEmployee||!value.professionalEmail))ctx.addIssue({code:'custom',path:['emailConfirmed'],message:'Only confirm a professional email provided by the employee.'})
  if(value.employmentVerificationStatus==='verified'&&(!value.confirmedCompany||!value.confirmedDesignation||!value.verificationDate))ctx.addIssue({code:'custom',path:['employmentVerificationStatus'],message:'Verified employment needs a confirmed company, designation and verification date.'})
  if(value.consentStatus==='confirmed'&&!value.consentConfirmedAt)ctx.addIssue({code:'custom',path:['consentStatus'],message:'Record when the employee confirmed consent.'})
  if(value.referralAvailability==='open'&&(
    value.employmentVerificationStatus!=='verified'||
    !value.confirmedCompany||
    !value.confirmedDesignation||
    !value.verificationDate||
    !value.professionalEmail||
    !value.emailProvidedByEmployee||
    !value.emailConfirmed||
    value.consentStatus!=='confirmed'||
    !value.consentConfirmedAt||
    value.confirmedTotalExperience===null||
    value.confirmedCompanyExperience===null||
    value.leadStatus==='rejected'
  ))ctx.addIssue({code:'custom',path:['referralAvailability'],message:'Open availability requires verified employment, confirmed experience, an employee-provided confirmed email, consent and open referral status.'})
  if(value.confirmedTotalExperience!==null&&value.confirmedCompanyExperience!==null&&value.confirmedCompanyExperience>value.confirmedTotalExperience)ctx.addIssue({code:'custom',path:['confirmedCompanyExperience'],message:'Experience at the current company cannot exceed total experience.'})
})

const pagingSchema=z.object({
  page:z.coerce.number().int().min(1).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(20),
  q:z.string().trim().max(180).optional(),
  company:z.string().trim().max(180).optional(),
  companySegment:z.string().trim().max(120).optional(),
  email:z.string().trim().max(180).optional(),
  location:z.string().trim().max(200).optional(),
  minExperience:z.coerce.number().min(0).max(80).optional(),
  maxExperience:z.coerce.number().min(0).max(80).optional(),
  employmentVerificationStatus:verificationStatus.optional(),
  emailVerificationStatus:emailVerificationStatus.optional(),
  consentStatus:consentStatus.optional(),
  referralAvailability:availabilityStatus.optional(),
  researchBatch:researchBatch.optional(),
  leadStatus:leadStatus.optional(),
  sortBy:z.enum(['name','company','location','createdAt','updatedAt']).default('createdAt'),
  sortOrder:z.enum(['asc','desc']).default('desc'),
}).refine((value)=>value.minExperience===undefined||value.maxExperience===undefined||value.minExperience<=value.maxExperience,'Minimum experience cannot exceed maximum experience.')
const studentPagingSchema=z.object({
  page:z.coerce.number().int().min(1).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(20),
  name:z.string().trim().max(140).optional(),
  company:z.string().trim().max(180).optional(),
  sortBy:z.enum(['name','company','location']).default('company'),
  sortOrder:z.enum(['asc','desc']).default('asc'),
})

const bulkStatusSchema=z.object({
  ids:z.array(z.string().regex(/^[\da-f]{24}$/i)).min(1).max(100),
  updates:z.object({
    leadStatus:z.enum(['research_lead','contacted','qualified','rejected']).optional(),
    employmentVerificationStatus:z.enum(['pending','not_current']).optional(),
    consentStatus:z.enum(['not_obtained','withdrawn']).optional(),
    emailVerificationStatus:z.enum(['not_tested','undeliverable']).optional(),
    referralAvailability:z.enum(['unknown','unavailable']).optional(),
  }).refine((value)=>Object.values(value).some((item)=>item!==undefined),'Select at least one status to update.'),
})

const regex=(value:string)=>new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i')
const present=(item:Record<string,unknown>)=>({
  id:String(item._id),
  sourceLeadId:item.sourceLeadId??null,
  name:item.name,
  company:item.company,
  companySegment:item.companySegment??'',
  designation:item.designation,
  experienceEvidence:item.experienceEvidence??'',
  location:item.location,
  linkedinUrl:item.linkedinUrl??null,
  publicEmail:item.publicEmail??'',
  publicEmailSourceUrl:item.publicEmailSourceUrl??'',
  publicEmailType:item.publicEmailType??'',
  emailVerificationStatus:item.emailVerificationStatus??'not_obtained',
  researchBatch:item.researchBatch??'manual',
  evidenceNotes:item.evidenceNotes??'',
  leadStatus:item.leadStatus,
  employmentVerificationStatus:item.employmentVerificationStatus,
  confirmedCompany:item.confirmedCompany??'',
  confirmedDesignation:item.confirmedDesignation??'',
  verificationDate:item.verificationDate??null,
  confirmedTotalExperience:item.confirmedTotalExperience??null,
  confirmedCompanyExperience:item.confirmedCompanyExperience??null,
  professionalEmail:item.professionalEmail??'',
  emailProvidedByEmployee:Boolean(item.emailProvidedByEmployee),
  emailConfirmed:Boolean(item.emailConfirmed),
  consentStatus:item.consentStatus,
  consentConfirmedAt:item.consentConfirmedAt??null,
  referralAvailability:item.referralAvailability,
  studentVisible:Boolean(item.studentVisible),
  promotedReferralId:item.promotedReferralId?String(item.promotedReferralId):null,
  createdAt:item.createdAt,
  updatedAt:item.updatedAt,
})

function isPromotionReady(lead:Pick<EmployeeLeadDocument,'leadStatus'|'employmentVerificationStatus'|'confirmedCompany'|'confirmedDesignation'|'verificationDate'|'confirmedTotalExperience'|'confirmedCompanyExperience'|'professionalEmail'|'emailProvidedByEmployee'|'emailConfirmed'|'consentStatus'|'consentConfirmedAt'|'referralAvailability'>):boolean{
  return lead.leadStatus!=='rejected'&&lead.employmentVerificationStatus==='verified'&&Boolean(lead.confirmedCompany&&lead.confirmedDesignation&&lead.verificationDate)&&lead.confirmedTotalExperience!==null&&lead.confirmedCompanyExperience!==null&&Boolean(lead.professionalEmail&&lead.emailProvidedByEmployee&&lead.emailConfirmed)&&lead.consentStatus==='confirmed'&&Boolean(lead.consentConfirmedAt)&&lead.referralAvailability==='open'
}

function leadFilter(query:z.infer<typeof pagingSchema>):Record<string,unknown>{
  const filter:Record<string,unknown>={}
  if(query.q)filter.$or=[{name:regex(query.q)},{company:regex(query.q)},{designation:regex(query.q)},{experienceEvidence:regex(query.q)},{location:regex(query.q)},{publicEmail:regex(query.q)},{publicEmailSourceUrl:regex(query.q)}]
  if(query.company)filter.company=regex(query.company)
  if(query.companySegment)filter.companySegment=regex(query.companySegment)
  if(query.email)filter.publicEmail=regex(query.email)
  if(query.location)filter.location=regex(query.location)
  if(query.employmentVerificationStatus)filter.employmentVerificationStatus=query.employmentVerificationStatus
  if(query.emailVerificationStatus)filter.emailVerificationStatus=query.emailVerificationStatus
  if(query.consentStatus)filter.consentStatus=query.consentStatus
  if(query.referralAvailability)filter.referralAvailability=query.referralAvailability
  if(query.researchBatch)filter.researchBatch=query.researchBatch
  if(query.leadStatus)filter.leadStatus=query.leadStatus
  if(query.minExperience!==undefined||query.maxExperience!==undefined){
    filter.confirmedTotalExperience={
      ...(query.minExperience!==undefined?{$gte:query.minExperience}:{}),
      ...(query.maxExperience!==undefined?{$lte:query.maxExperience}:{}),
    }
  }
  return filter
}

function keyClauses(records:ImportedEmployeeLead[]):Record<string,unknown>[]{
  const clauses:Record<string,unknown>[]=[]
  const sourceLeadIds=records.map((record)=>record.sourceLeadId)
  const emails=records.flatMap((record)=>record.normalizedPublicEmail?[record.normalizedPublicEmail]:[])
  const linkedIn=records.flatMap((record)=>record.normalizedLinkedInUrl?[record.normalizedLinkedInUrl]:[])
  const names=records.map((record)=>record.normalizedNameCompany)
  if(sourceLeadIds.length)clauses.push({sourceLeadId:{$in:sourceLeadIds}})
  if(emails.length){
    clauses.push({normalizedPublicEmail:{$in:emails}})
    clauses.push({normalizedProfessionalEmail:{$in:emails}})
  }
  if(linkedIn.length)clauses.push({normalizedLinkedInUrl:{$in:linkedIn}})
  if(names.length)clauses.push({normalizedNameCompany:{$in:names}})
  return clauses
}

export async function prepareImport(buffers:Buffer[],checkDatabase:boolean){
  const parsed=await parseEmployeeLeadWorkbooks(buffers)
  const seenIds=new Set<string>()
  const seenEmails=new Set<string>()
  const seenLinkedIn=new Set<string>()
  const seenNames=new Set<string>()
  const candidates:ImportedEmployeeLead[]=[]
  let duplicate=0
  let manualReview=0
  for(const record of parsed.records){
    const duplicateByPrimary=seenIds.has(record.sourceLeadId)||
      Boolean(record.normalizedPublicEmail&&seenEmails.has(record.normalizedPublicEmail))||
      Boolean(record.normalizedLinkedInUrl&&seenLinkedIn.has(record.normalizedLinkedInUrl))
    if(duplicateByPrimary){duplicate++;continue}
    if(seenNames.has(record.normalizedNameCompany)){manualReview++;continue}
    seenIds.add(record.sourceLeadId)
    if(record.normalizedPublicEmail)seenEmails.add(record.normalizedPublicEmail)
    if(record.normalizedLinkedInUrl)seenLinkedIn.add(record.normalizedLinkedInUrl)
    seenNames.add(record.normalizedNameCompany)
    candidates.push(record)
  }
  const clauses=keyClauses(candidates)
  const existing=checkDatabase&&clauses.length?await EmployeeLead.find({$or:clauses})
    .select('sourceLeadId normalizedPublicEmail normalizedProfessionalEmail normalizedLinkedInUrl normalizedNameCompany')
    .lean():[]
  const existingIds=new Set(existing.map((record)=>record.sourceLeadId).filter((value):value is string=>Boolean(value)))
  const existingEmails=new Set(existing.flatMap((record)=>[record.normalizedPublicEmail,record.normalizedProfessionalEmail]).filter((value):value is string=>Boolean(value)))
  const existingLinkedIn=new Set(existing.map((record)=>record.normalizedLinkedInUrl).filter((value):value is string=>Boolean(value)))
  const existingNames=new Set(existing.map((record)=>record.normalizedNameCompany).filter((value):value is string=>Boolean(value)))
  const ready=candidates.filter((record)=>{
    if(existingIds.has(record.sourceLeadId)||
      Boolean(record.normalizedPublicEmail&&existingEmails.has(record.normalizedPublicEmail))||
      Boolean(record.normalizedLinkedInUrl&&existingLinkedIn.has(record.normalizedLinkedInUrl))){duplicate++;return false}
    if(existingNames.has(record.normalizedNameCompany)){manualReview++;return false}
    return true
  })
  return {
    ready,
    invalidRows:parsed.invalidRows,
    workbooks:parsed.workbooks.map((workbook)=>({batch:workbook.batch,valid:workbook.records.length,invalid:workbook.invalidRows.length})),
    summary:{
      totalExamined:parsed.records.length+parsed.invalidRows.length,
      ready:ready.length,
      imported:0,
      duplicate,
      invalid:parsed.invalidRows.length,
      manualReview:manualReview+ready.length,
      databaseChecked:checkDatabase,
    },
  }
}

function assertImportTarget():void{
  if(env.NODE_ENV==='test')return
  if(env.EMPLOYEE_LEADS_IMPORT_TARGET==='disabled')throw new HttpError(409,'EMPLOYEE_LEADS_IMPORT_TARGET_REQUIRED','Workbook insertion is disabled until a local or staging database target is explicitly configured.')
  if(env.EMPLOYEE_LEADS_IMPORT_TARGET==='local'){
    const hostname=(()=>{try{return new URL(env.MONGODB_URI).hostname.toLowerCase()}catch{return ''}})()
    if(!['localhost','127.0.0.1','::1'].includes(hostname))throw new HttpError(409,'EMPLOYEE_LEADS_IMPORT_TARGET_MISMATCH','The configured local import target does not use a loopback MongoDB URI.')
  }
}

function shouldCheckImportDatabase():boolean{
  if(env.NODE_ENV==='test')return true
  if(env.EMPLOYEE_LEADS_IMPORT_TARGET==='disabled')return false
  assertImportTarget()
  return true
}

function applyValidatedLead(lead:HydratedEmployeeLead,data:z.infer<typeof updateSchema>,userId:mongoose.Types.ObjectId){
  const professionalEmail=data.professionalEmail||undefined
  const publicEmail=data.publicEmail||undefined
  const linkedinUrl=data.linkedinUrl||null
  lead.set({
    ...data,
    linkedinUrl,
    normalizedLinkedInUrl:linkedinUrl?normalizeLinkedInUrl(linkedinUrl):undefined,
    publicEmail,
    normalizedPublicEmail:publicEmail,
    normalizedNameCompany:normalizeNameCompany(data.name,data.company),
    professionalEmail,
    normalizedProfessionalEmail:professionalEmail,
    consentConfirmedAt:data.consentStatus==='confirmed'?data.consentConfirmedAt:null,
    consentConfirmedBy:data.consentStatus==='confirmed'?userId:null,
    referralAvailability:data.consentStatus==='confirmed'?data.referralAvailability:data.referralAvailability==='open'?'unknown':data.referralAvailability,
    studentVisible:data.studentVisible,
    updatedBy:userId,
  })
}

async function syncPromotedReferral(lead:HydratedEmployeeLead,userId:mongoose.Types.ObjectId){
  if(!lead.promotedReferralId)return
  const referral=await EmployeeReferral.findById(lead.promotedReferralId)
  if(!referral)return
  if(!isPromotionReady(lead)){
    referral.set({verified:false,consentConfirmed:false,availability:'unavailable',lastVerifiedAt:null,updatedBy:userId})
  }else{
    referral.set({
      name:lead.name,
      company:lead.confirmedCompany,
      designation:lead.confirmedDesignation,
      totalExperience:lead.confirmedTotalExperience,
      companyExperience:lead.confirmedCompanyExperience,
      location:lead.location,
      email:lead.professionalEmail,
      linkedinUrl:lead.linkedinUrl,
      availability:'open',
      verified:true,
      lastVerifiedAt:lead.verificationDate,
      consentConfirmed:true,
      updatedBy:userId,
    })
  }
  await referral.save()
}

function presentStudentResearchLead(item:Record<string,unknown>){
  return {
    id:String(item._id),
    name:item.name,
    company:item.company,
    companySegment:item.companySegment??'',
    designation:item.designation,
    location:item.location,
    experienceEvidence:item.experienceEvidence??'',
    verifiedExperience:item.employmentVerificationStatus==='verified'?item.confirmedTotalExperience??null:null,
    employmentVerified:item.employmentVerificationStatus==='verified',
    publicEmail:item.publicEmail??null,
    publicEmailSourceUrl:item.publicEmailSourceUrl??'',
    emailVerificationStatus:item.emailVerificationStatus,
    referralAvailability:item.referralAvailability,
  }
}

router.get('/',requireAuth,requireRole('student'),asyncRoute(async(req,res)=>{
  const query=studentPagingSchema.parse(req.query)
  const filter:Record<string,unknown>={
    studentVisible:true,
    publicEmail:{$type:'string',$regex:/^[^\s@]+@[^\s@]+\.[^\s@]+$/},
    leadStatus:{$nin:['rejected','promoted']},
    employmentVerificationStatus:{$ne:'not_current'},
  }
  if(query.name)filter.name=regex(query.name)
  if(query.company)filter.company=regex(query.company)
  const direction=query.sortOrder==='asc'?1:-1
  const startedAt=performance.now()
  let outcome:'success'|'error'='success'
  try{
    const [records,total]=await Promise.all([
      EmployeeLead.find(filter)
        .select('name company companySegment designation location experienceEvidence employmentVerificationStatus confirmedTotalExperience publicEmail publicEmailSourceUrl emailVerificationStatus referralAvailability')
        .sort({[query.sortBy]:direction,_id:1})
        .skip((query.page-1)*query.limit)
        .limit(query.limit)
        .lean(),
      EmployeeLead.countDocuments(filter),
    ])
    metric('employee_research_profiles.query',1,{outcome:'success'})
    res.json({data:records.map((record)=>presentStudentResearchLead(record)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
  }catch(error){
    outcome='error'
    metric('employee_research_profiles.query',1,{outcome})
    throw error
  }finally{
    metric('employee_research_profiles.query_duration_ms',performance.now()-startedAt,{outcome})
  }
}))

router.use('/admin',requireAuth,requireRole('admin'))

router.get('/admin',asyncRoute(async(req,res)=>{
  const query=pagingSchema.parse(req.query)
  const filter=leadFilter(query)
  const [records,total]=await Promise.all([
    EmployeeLead.find(filter).sort({[query.sortBy]:query.sortOrder==='asc'?1:-1,_id:1}).skip((query.page-1)*query.limit).limit(query.limit).lean(),
    EmployeeLead.countDocuments(filter),
  ])
  res.json({data:records.map((record)=>present(record)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
}))

router.post('/admin/import/preview',upload.array('files',2),asyncRoute(async(req,res)=>{
  const files=(req.files??[]) as Express.Multer.File[]
  if(files.length<1||files.length>2)throw new HttpError(400,'EMPLOYEE_LEADS_WORKBOOK_COUNT_INVALID','Choose the Batch 2 workbook, or both Batch 1 and Batch 2 workbooks.')
  const checkDatabase=shouldCheckImportDatabase()
  const preview=await prepareImport(files.map((file)=>file.buffer),checkDatabase)
  res.json({data:{summary:preview.summary,workbooks:preview.workbooks,invalidRows:preview.invalidRows,preview:preview.ready.slice(0,12).map(({sourceLeadId,name,company,designation,location,researchBatch})=>({sourceLeadId,name,company,designation,location,researchBatch}))}})
}))

router.post('/admin/import',upload.array('files',2),asyncRoute(async(req,res)=>{
  const files=(req.files??[]) as Express.Multer.File[]
  if(files.length<1||files.length>2)throw new HttpError(400,'EMPLOYEE_LEADS_WORKBOOK_COUNT_INVALID','Choose the Batch 2 workbook, or both Batch 1 and Batch 2 workbooks.')
  assertImportTarget()
  await EmployeeLead.createIndexes()
  const plan=await prepareImport(files.map((file)=>file.buffer),true)
  let imported=0
  let duplicate=plan.summary.duplicate
  let manualReview=plan.summary.manualReview-plan.ready.length
  for(const record of plan.ready){
    try{
      const result=await EmployeeLead.updateOne(
        {sourceLeadId:record.sourceLeadId},
        {$setOnInsert:{
          ...record,
          leadStatus:'research_lead',
          employmentVerificationStatus:'pending',
          confirmedCompany:'',
          confirmedDesignation:'',
          verificationDate:null,
          confirmedTotalExperience:null,
          confirmedCompanyExperience:null,
          professionalEmail:undefined,
          normalizedProfessionalEmail:undefined,
          emailProvidedByEmployee:false,
          emailConfirmed:false,
          consentStatus:'not_obtained',
          consentConfirmedAt:null,
          consentConfirmedBy:null,
          referralAvailability:'unknown',
          studentVisible:true,
          promotedReferralId:null,
          createdBy:req.auth!.userId,
          updatedBy:req.auth!.userId,
        }},
        {upsert:true},
      )
      if(result.upsertedCount)imported++
      else duplicate++
    }catch(error){
      if((error as {code?:number;keyPattern?:Record<string,unknown>}).code===11000){
        if((error as {keyPattern?:Record<string,unknown>}).keyPattern?.normalizedNameCompany)manualReview++
        else duplicate++
        continue
      }
      throw error
    }
  }
  manualReview+=imported
  const summary={totalExamined:plan.summary.totalExamined,imported,duplicate,invalid:plan.summary.invalid,manualReview}
  await writeAdminAudit(req,'employeeLead.import','employeeLead','bulk-import',summary)
  res.status(201).json({data:{summary,workbooks:plan.workbooks,invalidRows:plan.invalidRows}})
}))

router.post('/admin/bulk-status',asyncRoute(async(req,res)=>{
  const {ids,updates}=bulkStatusSchema.parse(req.body)
  const uniqueIds=[...new Set(ids)]
  if(uniqueIds.length!==ids.length)throw new HttpError(422,'DUPLICATE_SELECTION','Select each employee lead only once.')
  const records=await EmployeeLead.find({_id:{$in:uniqueIds}}).select('leadStatus promotedReferralId').lean()
  if(records.length!==uniqueIds.length)throw new HttpError(404,'EMPLOYEE_LEAD_NOT_FOUND','One or more selected leads no longer exist.')
  if(records.some((record)=>record.leadStatus==='promoted'||record.promotedReferralId))throw new HttpError(409,'PROMOTED_LEAD_BULK_EDIT','Promoted leads must be reviewed individually.')
  const safeUpdates:Record<string,unknown>={...updates,updatedBy:req.auth!.userId}
  if(updates.consentStatus){
    safeUpdates.consentConfirmedAt=null
    safeUpdates.consentConfirmedBy=null
  }
  if(updates.consentStatus==='withdrawn'||updates.consentStatus==='not_obtained'||updates.employmentVerificationStatus==='pending'||updates.employmentVerificationStatus==='not_current'||updates.leadStatus==='rejected')safeUpdates.referralAvailability='unknown'
  await EmployeeLead.updateMany({_id:{$in:uniqueIds}},{$set:safeUpdates})
  await writeAdminAudit(req,'employeeLead.bulkUpdate','employeeLead','bulk-update',{count:uniqueIds.length,fields:Object.keys(updates)})
  res.json({data:{updated:uniqueIds.length}})
}))

router.get('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Employee lead ID')
  if(!mongoose.isValidObjectId(id))throw new HttpError(400,'INVALID_ID','Employee lead ID is invalid.')
  const lead=await EmployeeLead.findById(id).lean()
  if(!lead)throw new HttpError(404,'EMPLOYEE_LEAD_NOT_FOUND','Employee lead not found.')
  res.json({data:present(lead)})
}))

router.put('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Employee lead ID')
  if(!mongoose.isValidObjectId(id))throw new HttpError(400,'INVALID_ID','Employee lead ID is invalid.')
  const data=updateSchema.parse(req.body)
  const lead=await EmployeeLead.findById(id)
  if(!lead)throw new HttpError(404,'EMPLOYEE_LEAD_NOT_FOUND','Employee lead not found.')
  if(data.leadStatus==='promoted'&&!lead.promotedReferralId)throw new HttpError(422,'PROMOTION_REQUIRED','Use Approve & Add to Employee Referrals to promote this lead.')
  applyValidatedLead(lead,data,req.auth!.userId)
  await lead.save()
  await syncPromotedReferral(lead,req.auth!.userId)
  await writeAdminAudit(req,'employeeLead.update','employeeLead',lead._id.toString(),{leadStatus:lead.leadStatus,employmentVerificationStatus:lead.employmentVerificationStatus,consentStatus:lead.consentStatus,referralAvailability:lead.referralAvailability,emailVerificationStatus:lead.emailVerificationStatus})
  res.json({data:present(lead.toObject())})
}))

router.post('/admin/:id/promote',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Employee lead ID')
  if(!mongoose.isValidObjectId(id))throw new HttpError(400,'INVALID_ID','Employee lead ID is invalid.')
  const lead=await EmployeeLead.findById(id)
  if(!lead)throw new HttpError(404,'EMPLOYEE_LEAD_NOT_FOUND','Employee lead not found.')
  if(!isPromotionReady(lead))throw new HttpError(422,'EMPLOYEE_LEAD_NOT_READY','Promotion requires verified current employment, confirmed experience, an employee-provided confirmed email, explicit consent and open referral availability.')
  let referral=lead.promotedReferralId?await EmployeeReferral.findById(lead.promotedReferralId):null
  if(!referral){
    const sameEmail=await EmployeeReferral.findOne({email:lead.professionalEmail})
    if(sameEmail){
      const sameProfile=sameEmail.linkedinUrl&&lead.normalizedLinkedInUrl?normalizeLinkedInUrl(sameEmail.linkedinUrl)===lead.normalizedLinkedInUrl:false
      if(!sameProfile)throw new HttpError(409,'REFERRAL_EMAIL_CONFLICT','This professional email is already used by a different employee referral. Review that record before promoting.')
      referral=sameEmail
    }else{
      referral=new EmployeeReferral({email:lead.professionalEmail,createdBy:req.auth!.userId,employeeLeadId:lead._id})
    }
  }
  referral.set({
    employeeLeadId:lead._id,
    name:lead.name,
    company:lead.confirmedCompany,
    designation:lead.confirmedDesignation,
    totalExperience:lead.confirmedTotalExperience,
    companyExperience:lead.confirmedCompanyExperience,
    location:lead.location,
    email:lead.professionalEmail,
    linkedinUrl:lead.linkedinUrl,
    skills:[],
    availability:'open',
    verified:true,
    lastVerifiedAt:lead.verificationDate,
    consentConfirmed:true,
    updatedBy:req.auth!.userId,
  })
  await referral.save()
  lead.set({leadStatus:'promoted',promotedReferralId:referral._id,studentVisible:false,updatedBy:req.auth!.userId})
  await lead.save()
  await writeAdminAudit(req,'employeeLead.promote','employeeReferral',referral._id.toString(),{employeeLeadId:lead._id.toString()})
  res.status(201).json({data:{lead:present(lead.toObject()),employeeReferralId:referral._id.toString()}})
}))

router.delete('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Employee lead ID')
  if(!mongoose.isValidObjectId(id))throw new HttpError(400,'INVALID_ID','Employee lead ID is invalid.')
  const lead=await EmployeeLead.findById(id)
  if(!lead)throw new HttpError(404,'EMPLOYEE_LEAD_NOT_FOUND','Employee lead not found.')
  if(lead.promotedReferralId){
    await EmployeeReferral.updateOne({_id:lead.promotedReferralId,employeeLeadId:lead._id},{$set:{availability:'unavailable',verified:false,consentConfirmed:false,lastVerifiedAt:null,employeeLeadId:null,updatedBy:req.auth!.userId}})
  }
  await lead.deleteOne()
  await writeAdminAudit(req,'employeeLead.delete','employeeLead',lead._id.toString(),{company:lead.company,wasPromoted:Boolean(lead.promotedReferralId)})
  res.json({data:{deleted:true,id:lead._id.toString()}})
}))

export default router
