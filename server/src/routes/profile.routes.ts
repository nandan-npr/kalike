import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError } from '../http/errors.js'
import { StudentProfile } from '../models/StudentProfile.js'
import { User } from '../models/User.js'

const router=Router()
const educationSchema=z.object({school:z.string().max(180).optional(),degree:z.string().max(140).optional(),branch:z.string().max(140).optional(),graduationYear:z.number().int().min(1900).max(2200).optional(),district:z.string().max(120).optional()})
const updateSchema=z.object({
  fullName:z.string().trim().min(2).max(120).optional(),
  email:z.email().transform((value)=>value.toLowerCase().trim()).optional(),
  mobile:z.string().trim().min(8).max(32).optional(),
  headline:z.string().trim().max(120).optional(),about:z.string().trim().max(1000).optional(),city:z.string().trim().max(120).optional(),
  education:z.array(educationSchema).max(12).optional(),skills:z.array(z.string().trim().min(1).max(80)).max(100).optional(),
  careerPreferences:z.object({role:z.string().trim().max(140),location:z.string().trim().max(140),type:z.enum(['Internship','Full-time','Either',''])}).optional(),
})
router.use(requireAuth,requireRole('student'))

router.get('/me',asyncRoute(async(req,res)=>{
  const [user,profile]=await Promise.all([User.findById(req.auth!.userId).lean(),StudentProfile.findOne({userId:req.auth!.userId}).lean()])
  if(!user||!profile)throw new HttpError(404,'PROFILE_NOT_FOUND','Student profile is not available.')
  res.json({data:{id:user._id.toString(),fullName:user.fullName,email:user.email,mobile:user.mobile,headline:profile.headline,about:profile.about,city:profile.city,education:profile.education,skills:profile.skills,careerPreferences:profile.careerPreferences,resumeId:profile.resumeId?.toString()??null}})
}))

router.patch('/me',asyncRoute(async(req,res)=>{
  const update=updateSchema.parse(req.body)
  const {fullName,email,mobile,...profileFields}=update
  if(email){
    const conflict=await User.exists({email,_id:{$ne:req.auth!.userId}})
    if(conflict)throw new HttpError(409,'EMAIL_ALREADY_EXISTS','That email address is already in use.')
  }
  const [user,profile]=await Promise.all([
    User.findByIdAndUpdate(req.auth!.userId,{$set:{...(fullName?{fullName}:{}),...(email?{email}:{}),...(mobile?{mobile}:{})}},{returnDocument:'after',runValidators:true}),
    StudentProfile.findOneAndUpdate({userId:req.auth!.userId},{$set:profileFields},{returnDocument:'after',runValidators:true}),
  ])
  if(!user||!profile)throw new HttpError(404,'PROFILE_NOT_FOUND','Student profile is not available.')
  res.json({data:{id:user._id.toString(),fullName:user.fullName,email:user.email,mobile:user.mobile,headline:profile.headline,about:profile.about,city:profile.city,education:profile.education,skills:profile.skills,careerPreferences:profile.careerPreferences,resumeId:profile.resumeId?.toString()??null}})
}))

export default router
