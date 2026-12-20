import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { JobListing } from '../models/JobListing.js'
import { writeAdminAudit } from '../services/audit.js'

const router=Router()
const statusValues=['active','expired','closed'] as const
const jobSchema=z.object({
  company:z.string().trim().min(2).max(180),title:z.string().trim().min(2).max(180),description:z.string().trim().min(10).max(12000),
  eligibility:z.string().trim().max(4000).default(''),requiredSkills:z.array(z.string().trim().min(1).max(80)).max(60).default([]),
  district:z.string().trim().min(2).max(120),city:z.string().trim().min(2).max(120),industry:z.string().trim().min(2).max(120),
  experience:z.string().trim().min(2).max(80),employmentType:z.enum(['Internship','Apprenticeship','Full-time','Not specified']),salary:z.string().trim().max(120).nullable().default(null),
  deadline:z.coerce.date().nullable().default(null),applicationUrl:z.url().refine((value)=>value.startsWith('https://'),'Use the original HTTPS posting URL.'),source:z.url().refine((value)=>value.startsWith('https://'),'Use an HTTPS source URL.'),
  applyUrl:z.url().refine((value)=>value.startsWith('https://'),'Use an HTTPS application URL.').optional(),sourceUrl:z.url().refine((value)=>value.startsWith('https://'),'Use an HTTPS source URL.').optional(),sourceUrls:z.array(z.url().refine((value)=>value.startsWith('https://'),'Use HTTPS source URLs.')).max(20).optional(),location:z.string().trim().max(200).optional(),verificationNote:z.string().trim().max(2000).optional(),
  verified:z.boolean().default(false),verificationDate:z.coerce.date().nullable().optional(),status:z.enum(statusValues).default('active'),published:z.boolean().default(false),
})
const statusSchema=z.object({status:z.enum(statusValues)})
const verificationSchema=z.object({verified:z.boolean(),verificationDate:z.coerce.date().nullable().optional()})
const publishSchema=z.object({published:z.boolean()})
const pagingSchema=z.object({page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(100).default(20),q:z.string().trim().max(120).optional(),district:z.string().max(120).optional(),city:z.string().max(120).optional(),industry:z.string().max(120).optional(),experience:z.string().max(80).optional(),type:z.enum(['Internship','Apprenticeship','Full-time','Not specified']).optional(),status:z.enum(statusValues).optional(),published:z.enum(['true','false']).transform((value)=>value==='true').optional(),verified:z.enum(['true','false']).transform((value)=>value==='true').optional()})
const regex=(value:string)=>new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i')
const present=(job:Record<string,unknown>)=>({id:String(job._id),company:job.company,title:job.title,description:job.description,eligibility:job.eligibility,requiredSkills:job.requiredSkills,city:job.city,district:job.district,location:job.location,industry:job.industry,experience:job.experience,type:job.employmentType,salary:job.salary??null,deadline:job.deadline,url:job.applicationUrl,applyUrl:job.applyUrl??job.applicationUrl,source:job.source,sourceUrl:job.sourceUrl??job.source,sourceUrls:job.sourceUrls??[job.sourceUrl??job.source],verificationNote:job.verificationNote,verified:Boolean(job.verificationDate),verificationDate:job.verificationDate,status:job.status,published:job.published,createdAt:job.createdAt,updatedAt:job.updatedAt})

router.get('/',asyncRoute(async(req,res)=>{
  const query=pagingSchema.parse(req.query)
  const filter:Record<string,unknown>={status:'active',published:true,verificationDate:{$ne:null},$or:[{deadline:null},{deadline:{$gt:new Date()}}]}
  if(query.q)filter.$text={$search:query.q}
  if(query.district)filter.district=regex(query.district)
  if(query.city)filter.city=regex(query.city)
  if(query.industry)filter.industry=regex(query.industry)
  if(query.experience)filter.experience=regex(query.experience)
  if(query.type)filter.employmentType=query.type
  const [items,total]=await Promise.all([JobListing.find(filter).sort({verificationDate:-1,createdAt:-1}).skip((query.page-1)*query.limit).limit(query.limit).lean(),JobListing.countDocuments(filter)])
  res.json({data:items.map((item)=>present(item)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
}))

router.use('/admin',requireAuth,requireRole('admin'))
router.get('/admin',asyncRoute(async(req,res)=>{
  const query=pagingSchema.parse(req.query)
  const filter:Record<string,unknown>={}
  if(query.q)filter.$or=[{title:regex(query.q)},{company:regex(query.q)},{city:regex(query.q)}]
  if(query.district)filter.district=regex(query.district)
  if(query.city)filter.city=regex(query.city)
  if(query.industry)filter.industry=regex(query.industry)
  if(query.experience)filter.experience=regex(query.experience)
  if(query.type)filter.employmentType=query.type
  if(query.status)filter.status=query.status
  if(query.published!==undefined)filter.published=query.published
  if(query.verified!==undefined)filter.verificationDate=query.verified?{$ne:null}:null
  const [items,total]=await Promise.all([JobListing.find(filter).sort({createdAt:-1}).skip((query.page-1)*query.limit).limit(query.limit).lean(),JobListing.countDocuments(filter)])
  res.json({data:items.map((item)=>present(item)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
}))

router.post('/admin',asyncRoute(async(req,res)=>{
  const data=jobSchema.parse(req.body)
  const job=await JobListing.create({...data,applyUrl:data.applyUrl??data.applicationUrl,sourceUrl:data.sourceUrl??data.source,sourceUrls:data.sourceUrls??[data.sourceUrl??data.source],verificationDate:data.verified?(data.verificationDate??new Date()):null,createdBy:req.auth!.userId,updatedBy:req.auth!.userId})
  await writeAdminAudit(req,'job.create','job',job._id.toString(),{verified:job.verificationDate!==null,published:job.published})
  res.status(201).json({data:present(job.toObject())})
}))

router.post('/admin/import',asyncRoute(async(req,res)=>{
  const rows=z.array(jobSchema).min(1).max(100).parse(req.body)
  const docs=rows.map((data)=>({...data,verificationDate:data.verified?(data.verificationDate??new Date()):null,createdBy:req.auth!.userId,updatedBy:req.auth!.userId}))
  const inserted=await JobListing.insertMany(docs,{ordered:true})
  await writeAdminAudit(req,'job.import','job','',{count:inserted.length})
  res.status(201).json({data:inserted.map((item)=>present(item.toObject())),meta:{inserted:inserted.length}})
}))

router.get('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Job ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Job ID is invalid.')
  const job=await JobListing.findById(id).lean()
  if(!job)throw new HttpError(404,'JOB_NOT_FOUND','Job record not found.')
  res.json({data:present(job)})
}))

router.put('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Job ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Job ID is invalid.')
  const data=jobSchema.parse(req.body)
  const current=await JobListing.findById(id)
  if(!current)throw new HttpError(404,'JOB_NOT_FOUND','Job record not found.')
  current.set({...data,...(data.applyUrl!==undefined?{applyUrl:data.applyUrl}:{}),...(data.sourceUrl!==undefined?{sourceUrl:data.sourceUrl}:{}),...(data.sourceUrls!==undefined?{sourceUrls:data.sourceUrls}:{}),...(data.location!==undefined?{location:data.location}:{}),...(data.verificationNote!==undefined?{verificationNote:data.verificationNote}:{}),verificationDate:data.verified?(data.verificationDate??current.verificationDate??new Date()):null,updatedBy:req.auth!.userId})
  await current.save()
  await writeAdminAudit(req,'job.update','job',current._id.toString(),{fields:Object.keys(data)})
  res.json({data:present(current.toObject())})
}))

router.patch('/admin/:id/status',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Job ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Job ID is invalid.')
  const {status}=statusSchema.parse(req.body)
  const job=await JobListing.findByIdAndUpdate(id,{$set:{status,updatedBy:req.auth!.userId}},{returnDocument:'after',runValidators:true})
  if(!job)throw new HttpError(404,'JOB_NOT_FOUND','Job record not found.')
  await writeAdminAudit(req,'job.status','job',job._id.toString(),{status})
  res.json({data:present(job.toObject())})
}))

router.patch('/admin/:id/verification',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Job ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Job ID is invalid.')
  const {verified,verificationDate}=verificationSchema.parse(req.body)
  const job=await JobListing.findByIdAndUpdate(id,{$set:{verificationDate:verified?(verificationDate??new Date()):null,updatedBy:req.auth!.userId}},{returnDocument:'after',runValidators:true})
  if(!job)throw new HttpError(404,'JOB_NOT_FOUND','Job record not found.')
  await writeAdminAudit(req,'job.verification','job',job._id.toString(),{verified,verificationDate:job.verificationDate})
  res.json({data:present(job.toObject())})
}))

router.patch('/admin/:id/publish',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Job ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Job ID is invalid.')
  const {published}=publishSchema.parse(req.body)
  const job=await JobListing.findByIdAndUpdate(id,{$set:{published,updatedBy:req.auth!.userId}},{returnDocument:'after',runValidators:true})
  if(!job)throw new HttpError(404,'JOB_NOT_FOUND','Job record not found.')
  await writeAdminAudit(req,published?'job.publish':'job.unpublish','job',job._id.toString(),{published})
  res.json({data:present(job.toObject())})
}))

router.delete('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Job ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Job ID is invalid.')
  const job=await JobListing.findByIdAndDelete(id)
  if(!job)throw new HttpError(404,'JOB_NOT_FOUND','Job record not found.')
  await writeAdminAudit(req,'job.delete','job',job._id.toString(),{company:job.company,title:job.title})
  res.json({data:{deleted:true,id:job._id.toString()}})
}))

export default router
