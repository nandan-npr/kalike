import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { HrContact } from '../models/HrContact.js'
import { writeAdminAudit } from '../services/audit.js'

const router=Router()
const emailTypes=['individual_professional','public_professional_email','official_named_contact','public_hr_contact','shared_company_hr_mailbox','shared_company_recruitment_mailbox','not_publicly_listed'] as const
const contactSchema=z.object({name:z.string().trim().min(2).max(140),company:z.string().trim().min(2).max(180),phone:z.string().trim().max(32).nullable().default(null),email:z.email().transform((value)=>value.toLowerCase().trim()),district:z.string().trim().max(120).default(''),verificationSource:z.string().max(500).url().refine((value)=>value.startsWith('https://'),'Use an HTTPS public verification source.'),verified:z.boolean().default(false),emailType:z.enum(emailTypes).optional(),location:z.string().trim().max(200).optional(),linkedinUrl:z.url().refine((value)=>value.startsWith('https://'),'Use an HTTPS profile URL.').nullable().optional(),sourceUrl:z.url().refine((value)=>value.startsWith('https://'),'Use an HTTPS source URL.').optional(),sourceUrls:z.array(z.url().refine((value)=>value.startsWith('https://'),'Use HTTPS source URLs.')).max(20).optional(),verificationDate:z.coerce.date().nullable().optional(),verificationNote:z.string().trim().max(2000).optional()})
const pagingSchema=z.object({page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(100).default(20),q:z.string().trim().max(120).optional(),company:z.string().max(180).optional(),district:z.string().max(120).optional()})
const regex=(value:string)=>new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i')
const present=(item:Record<string,unknown>)=>({id:String(item._id),name:item.name,company:item.company,phone:item.phone??null,email:item.email,emailType:item.emailType??null,location:item.location??'',linkedinUrl:item.linkedinUrl??null,sourceUrl:item.sourceUrl??item.verificationSource,sourceUrls:item.sourceUrls??[item.sourceUrl??item.verificationSource],verificationDate:item.verificationDate??item.verifiedAt,verificationNote:item.verificationNote??'',district:item.district,verified:Boolean(item.verifiedAt),verifiedAt:item.verifiedAt,verificationSource:item.verificationSource,createdAt:item.createdAt,updatedAt:item.updatedAt})

router.get('/',asyncRoute(async(req,res)=>{
  const query=pagingSchema.parse(req.query)
  const filter:Record<string,unknown>={verifiedAt:{$ne:null}}
  if(query.q)filter.$or=[{name:regex(query.q)},{company:regex(query.q)},{email:regex(query.q)}]
  if(query.company)filter.company=regex(query.company)
  if(query.district)filter.district=regex(query.district)
  const [items,total]=await Promise.all([HrContact.find(filter).sort({company:1,name:1}).skip((query.page-1)*query.limit).limit(query.limit).lean(),HrContact.countDocuments(filter)])
  res.json({data:items.map((item)=>present(item)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
}))

router.use('/admin',requireAuth,requireRole('admin'))
router.get('/admin',asyncRoute(async(req,res)=>{
  const query=pagingSchema.parse(req.query)
  const filter:Record<string,unknown>={}
  if(query.q)filter.$or=[{name:regex(query.q)},{company:regex(query.q)},{email:regex(query.q)}]
  if(query.company)filter.company=regex(query.company)
  if(query.district)filter.district=regex(query.district)
  const [items,total]=await Promise.all([HrContact.find(filter).sort({createdAt:-1}).skip((query.page-1)*query.limit).limit(query.limit).lean(),HrContact.countDocuments(filter)])
  res.json({data:items.map((item)=>present(item)),meta:{page:query.page,limit:query.limit,total,pages:Math.ceil(total/query.limit)}})
}))

router.post('/admin',asyncRoute(async(req,res)=>{
  const data=contactSchema.parse(req.body)
  const contact=await HrContact.create({...data,phone:data.phone||null,sourceUrl:data.sourceUrl??data.verificationSource,sourceUrls:data.sourceUrls??[data.sourceUrl??data.verificationSource],verificationDate:data.verificationDate??(data.verified?new Date():null),verifiedAt:data.verified?new Date():null,createdBy:req.auth!.userId,updatedBy:req.auth!.userId})
  await writeAdminAudit(req,'hr.create','hrContact',contact._id.toString(),{verified:contact.verifiedAt!==null})
  res.status(201).json({data:present(contact.toObject())})
}))
router.get('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Contact ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Contact ID is invalid.')
  const contact=await HrContact.findById(id).lean()
  if(!contact)throw new HttpError(404,'HR_CONTACT_NOT_FOUND','HR contact record not found.')
  res.json({data:present(contact)})
}))
router.put('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Contact ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Contact ID is invalid.')
  const data=contactSchema.parse(req.body)
  const existing=await HrContact.findById(id)
  if(!existing)throw new HttpError(404,'HR_CONTACT_NOT_FOUND','HR contact record not found.')
  existing.set({...data,phone:data.phone||null,...(data.emailType!==undefined?{emailType:data.emailType}:{}),...(data.location!==undefined?{location:data.location}:{}),...(data.linkedinUrl!==undefined?{linkedinUrl:data.linkedinUrl}:{}),...(data.sourceUrl!==undefined?{sourceUrl:data.sourceUrl}:{}),...(data.sourceUrls!==undefined?{sourceUrls:data.sourceUrls}:{}),...(data.verificationDate!==undefined?{verificationDate:data.verificationDate}:{}),...(data.verificationNote!==undefined?{verificationNote:data.verificationNote}:{}),verifiedAt:data.verified?(existing.verifiedAt??new Date()):null,updatedBy:req.auth!.userId})
  await existing.save()
  await writeAdminAudit(req,'hr.update','hrContact',existing._id.toString(),{fields:Object.keys(data)})
  res.json({data:present(existing.toObject())})
}))
router.delete('/admin/:id',asyncRoute(async(req,res)=>{
  const id=routeParam(req.params.id,'Contact ID')
  if(!/^[\da-f]{24}$/i.test(id))throw new HttpError(400,'INVALID_ID','Contact ID is invalid.')
  const contact=await HrContact.findByIdAndDelete(id)
  if(!contact)throw new HttpError(404,'HR_CONTACT_NOT_FOUND','HR contact record not found.')
  await writeAdminAudit(req,'hr.delete','hrContact',contact._id.toString(),{company:contact.company})
  res.json({data:{deleted:true,id:contact._id.toString()}})
}))

export default router
