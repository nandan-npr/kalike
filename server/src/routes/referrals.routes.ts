import { Router } from 'express'
import { z } from 'zod'
import { metric } from '@vercel/functions'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { EmployeeReferral } from '../models/EmployeeReferral.js'
import { writeAdminAudit } from '../services/audit.js'

const router=Router()
const employeeSchema=z.object({
  name:z.string().trim().min(2).max(140),
  company:z.string().trim().min(2).max(180),
  designation:z.string().trim().min(2).max(160),
  totalExperience:z.number().min(0).max(80),
  companyExperience:z.number().min(0).max(80),
  location:z.string().trim().min(2).max(200),
  email:z.email().transform((value)=>value.toLowerCase().trim()),
  linkedinUrl:z.union([z.literal(''),z.url().refine((value)=>value.startsWith('https://'),'Use an HTTPS profile URL.')]).nullable().optional(),
  skills:z.array(z.string().trim().min(1).max(80)).max(60).default([]),
  availability:z.enum(['open','unavailable']).default('unavailable'),
  verified:z.boolean().default(false),
  lastVerifiedAt:z.coerce.date().nullable().optional(),
  consentConfirmed:z.boolean().default(false),
}).refine((value)=>value.companyExperience<=value.totalExperience,'Experience at the current company cannot exceed total experience.')
  .refine((value)=>value.availability!=='open'||value.consentConfirmed,{message:'Confirm employee consent before setting referral availability to open.',path:['consentConfirmed']})

const pagingSchema=z.object({
  page:z.coerce.number().int().min(1).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(20),
  q:z.string().trim().max(180).optional(),
  company:z.string().trim().max(180).optional(),
  name:z.string().trim().max(140).optional(),
  designation:z.string().trim().max(160).optional(),
  location:z.string().trim().max(200).optional(),
  minExperience:z.coerce.number().min(0).max(80).optional(),
  maxExperience:z.coerce.number().min(0).max(80).optional(),
  availability:z.enum(['open','unavailable']).optional(),
  verified:z.enum(['true','false']).transform((value)=>value==='true').optional(),
  consentConfirmed:z.enum(['true','false']).transform((value)=>value==='true').optional(),
  sortBy:z.enum(['company','name','designation','totalExperience','createdAt']).default('company'),
  sortOrder:z.enum(['asc','desc']).default('asc'),
}).refine((value)=>value.minExperience===undefined||value.maxExperience===undefined||value.minExperience<=value.maxExperience,'Minimum experience cannot exceed maximum experience.')
const studentPagingSchema=z.object({
  page:z.coerce.number().int().min(1).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(20),
  name:z.string().trim().max(140).optional(),
  company:z.string().trim().max(180).optional(),
  sortBy:z.enum(['company','name']).default('company'),
  sortOrder:z.enum(['asc','desc']).default('asc'),
})

const regex=(value:string)=>new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i')
const present=(item:Record<string,unknown>)=>({
  id:String(item._id),
  name:item.name,
  company:item.company,
  designation:item.designation,
  totalExperience:item.totalExperience,
  companyExperience:item.companyExperience,
  location:item.location,
  email:item.email,
  linkedinUrl:item.linkedinUrl??null,
  skills:item.skills??[],
  availability:item.availability,
  verified:Boolean(item.verified),
  lastVerifiedAt:item.lastVerifiedAt??null,
  consentConfirmed:Boolean(item.consentConfirmed),
  createdAt:item.createdAt,
  updatedAt:item.updatedAt,
})

function makeFilter(query:z.infer<typeof pagingSchema>):Record<string,unknown>{
  const filter:Record<string,unknown>={}
  if(query.q)filter.$or=[{name:regex(query.q)},{company:regex(query.q)}]
  if(query.company)filter.company=regex(query.company)
  if(query.name)filter.name=regex(query.name)
  if(query.designation)filter.designation=regex(query.designation)
  if(query.location)filter.location=regex(query.location)
  if(query.minExperience!==undefined||query.maxExperience!==undefined){
    filter.totalExperience={
      ...(query.minExperience!==undefined?{$gte:query.minExperience}:{}),
      ...(query.maxExperience!==undefined?{$lte:query.maxExperience}:{}),
    }
  }
  if(query.availability)filter.availability=query.availability
  if(query.verified!==undefined)filter.verified=query.verified
  if(query.consentConfirmed!==undefined)filter.consentConfirmed=query.consentConfirmed
  return filter
}

function makeStudentFilter(query:z.infer<typeof studentPagingSchema>):Record<string,unknown>{
  const filter:Record<string,unknown>={availability:'open',verified:true,consentConfirmed:true}
  if(query.name)filter.name=regex(query.name)
  if(query.company)filter.company=regex(query.company)
  return filter
}

function listQuery(query:{page:number;limit:number;sortBy:string;sortOrder:'asc'|'desc'},filter:Record<string,unknown>){
  const sortDirection=query.sortOrder==='asc'?1:-1
  return Promise.all([
    EmployeeReferral.find(filter)
      .sort({[query.sortBy]:sortDirection,_id:1})
      .skip((query.page-1)*query.limit)
      .limit(query.limit)
      .lean(),
    EmployeeReferral.countDocuments(filter),
  ])
}

router.get('/',requireAuth,requireRole('student'),asyncRoute(async(req,res)=>{
  const query=studentPagingSchema.parse(req.query)
  const filter=makeStudentFilter(query)
  const startedAt=performance.now()
  let outcome:'success'|'error'='success'
  try{
    const [items,total]=await listQuery(query,filter)
    metric('employee_verified_referrals.query',1,{outcome:'success'})
    res.json({data:items.map((item)=>present(item)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
  }catch(error){
    outcome='error'
    metric('employee_verified_referrals.query',1,{outcome})
    throw error
  }finally{
    metric('employee_verified_referrals.query_duration_ms',performance.now()-startedAt,{outcome})
  }
}))

router.use('/admin',requireAuth,requireRole('admin'))
router.get('/admin',asyncRoute(async(req,res)=>{
  const query=pagingSchema.parse(req.query)
  const filter=makeFilter(query)
  const [items,total]=await listQuery(query,filter)
  res.json({data:items.map((item)=>present(item)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
}))
router.post('/admin',asyncRoute(async(req,res)=>{
  const data=employeeSchema.parse(req.body)
  const employee=await EmployeeReferral.create({
    ...data,
    linkedinUrl:data.linkedinUrl||null,
    lastVerifiedAt:data.verified?(data.lastVerifiedAt??new Date()):null,
    createdBy:req.auth!.userId,
    updatedBy:req.auth!.userId,
  })
  await writeAdminAudit(req,'referral.create','employeeReferral',employee._id.toString(),{verified:employee.verified,availability:employee.availability,consentConfirmed:employee.consentConfirmed})
  res.status(201).json({data:present(employee.toObject())})
}))
router.get('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Employee referral ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Employee referral ID is invalid.')
  const employee=await EmployeeReferral.findById(id).lean()
  if(!employee)throw new HttpError(404,'EMPLOYEE_REFERRAL_NOT_FOUND','Employee referral record not found.')
  res.json({data:present(employee)})
}))
router.put('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Employee referral ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Employee referral ID is invalid.')
  const data=employeeSchema.parse(req.body)
  const existing=await EmployeeReferral.findById(id)
  if(!existing)throw new HttpError(404,'EMPLOYEE_REFERRAL_NOT_FOUND','Employee referral record not found.')
  existing.set({
    ...data,
    linkedinUrl:data.linkedinUrl||null,
    lastVerifiedAt:data.verified?(data.lastVerifiedAt??(existing.verified?existing.lastVerifiedAt:new Date())):null,
    updatedBy:req.auth!.userId,
  })
  await existing.save()
  await writeAdminAudit(req,'referral.update','employeeReferral',existing._id.toString(),{fields:Object.keys(data),consentConfirmed:existing.consentConfirmed,availability:existing.availability})
  res.json({data:present(existing.toObject())})
}))
router.delete('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Employee referral ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Employee referral ID is invalid.')
  const employee=await EmployeeReferral.findByIdAndDelete(id)
  if(!employee)throw new HttpError(404,'EMPLOYEE_REFERRAL_NOT_FOUND','Employee referral record not found.')
  await writeAdminAudit(req,'referral.delete','employeeReferral',employee._id.toString(),{company:employee.company})
  res.json({data:{deleted:true,id:employee._id.toString()}})
}))

export default router
