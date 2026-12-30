import { createHash, randomBytes } from 'node:crypto'
import { Router } from 'express'
import type { Request, Response } from 'express'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { env } from '../config/env.js'
import { REFRESH_COOKIE, clearSessionCookies, hashSecret, issueSession, requireAuth, rotateRefreshSession } from '../http/auth.js'
import { asyncRoute, HttpError } from '../http/errors.js'
import { adminLoginLimiter, studentLoginLimiter, type LoginAudience } from '../http/loginRateLimits.js'
import { createSharedRateLimitStore } from '../http/sharedRateLimitStore.js'
import { AuthSession } from '../models/AuthSession.js'
import { PasswordResetToken } from '../models/PasswordResetToken.js'
import { StudentProfile } from '../models/StudentProfile.js'
import { User } from '../models/User.js'
import { getSmtpFailureMetadata, isMailerConfigured, sendPasswordResetEmail } from '../services/mailer.js'
import { hashPassword, verifyPassword } from '../services/passwords.js'
import { deleteResumeForOwner, storeResume } from '../services/resumeStorage.js'

const router=Router()
const RATE_WINDOW_MS=60*60*1000
const bodyKey=(req:Request,field:'email'|'token')=>{
  const value=req.body?.[field]
  const normalized=typeof value==='string'?value.trim().toLowerCase():'missing'
  return createHash('sha256').update(normalized).digest('hex')
}
const registrationLimiter=rateLimit({windowMs:RATE_WINDOW_MS,limit:env.NODE_ENV==='test'?1000:500,store:createSharedRateLimitStore('registration-ip',RATE_WINDOW_MS),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'REGISTRATION_RATE_LIMITED',message:'Too many account creation attempts from this network. Please try again later.'}})}})
const registrationEmailLimiter=rateLimit({windowMs:RATE_WINDOW_MS,limit:env.NODE_ENV==='test'?1000:5,keyGenerator:(req)=>bodyKey(req,'email'),store:createSharedRateLimitStore('registration-email',RATE_WINDOW_MS),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'REGISTRATION_RATE_LIMITED',message:'Too many account creation attempts for this email address. Please try again later.'}})}})
const forgotPasswordIpLimiter=rateLimit({windowMs:RATE_WINDOW_MS,limit:env.NODE_ENV==='test'?1000:30,store:createSharedRateLimitStore('forgot-password-ip',RATE_WINDOW_MS),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'RESET_RATE_LIMITED',message:'Too many password reset requests from this network. Please try again later.'}})}})
const forgotPasswordLimiter=rateLimit({windowMs:RATE_WINDOW_MS,limit:env.NODE_ENV==='test'?1000:4,keyGenerator:(req)=>bodyKey(req,'email'),store:createSharedRateLimitStore('forgot-password',RATE_WINDOW_MS),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'RESET_RATE_LIMITED',message:'Too many password reset requests for this address. Please try again later.'}})}})
const resetPasswordIpLimiter=rateLimit({windowMs:RATE_WINDOW_MS,limit:env.NODE_ENV==='test'?1000:50,store:createSharedRateLimitStore('reset-password-ip',RATE_WINDOW_MS),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'RESET_RATE_LIMITED',message:'Too many password reset attempts from this network. Please try again later.'}})}})
const resetPasswordLimiter=rateLimit({windowMs:RATE_WINDOW_MS,limit:env.NODE_ENV==='test'?1000:10,keyGenerator:(req)=>bodyKey(req,'token'),store:createSharedRateLimitStore('reset-password',RATE_WINDOW_MS),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'RESET_RATE_LIMITED',message:'Too many reset attempts for this link. Please try again later.'}})}})
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1},fileFilter(_req,file,callback){const ext=file.originalname.toLowerCase().split('.').pop();if(ext==='pdf'||ext==='docx'){callback(null,true);return}callback(new HttpError(415,'RESUME_TYPE_INVALID','Upload a PDF or DOCX file.'))}})
const passwordSchema=z.string().min(10,'Use at least 10 characters.').max(72,'Password must be at most 72 characters.').refine((value)=>Buffer.byteLength(value,'utf8')<=72,'Password must be at most 72 UTF-8 bytes.')
const registerSchema=z.object({fullName:z.string().trim().min(2).max(120),email:z.email().transform((value)=>value.toLowerCase().trim()),mobile:z.string().trim().min(8).max(32),collegeName:z.string().trim().min(2).max(180),password:passwordSchema})
const loginSchema=z.object({email:z.email().transform((value)=>value.toLowerCase().trim()),password:z.string().min(1).max(128)})
const emailSchema=z.object({email:z.email().transform((value)=>value.toLowerCase().trim())})
const resetSchema=z.object({token:z.string().min(32).max(256),password:passwordSchema})
const changePasswordSchema=z.object({currentPassword:z.string().min(1).max(128),newPassword:passwordSchema})
const publicUser=(user:{_id:{toString():string};fullName:string;email:string;mobile:string;role:string})=>({id:user._id.toString(),fullName:user.fullName,email:user.email,mobile:user.mobile,role:user.role})

router.post('/register',registrationLimiter,upload.single('resume'),registrationEmailLimiter,asyncRoute(async(req,res)=>{
  const data=registerSchema.parse(req.body)
  const passwordHash=await hashPassword(data.password)
  let user:InstanceType<typeof User>|undefined
  try{
    user=await User.create({fullName:data.fullName,email:data.email,mobile:data.mobile,passwordHash,role:'student'})
    await StudentProfile.create({userId:user._id,education:[{school:data.collegeName}]})
    if(req.file)await storeResume(user._id,req.file)
    await issueSession(user._id,res)
    res.status(201).json({data:{user:publicUser(user)}})
  }catch(error){
    if(user){await Promise.all([StudentProfile.deleteOne({userId:user._id}),User.deleteOne({_id:user._id}),deleteResumeForOwner(user._id).catch(()=>undefined)])}
    throw error
  }
}))

async function signIn(req:Request,res:Response,audience:LoginAudience):Promise<void>{
  const data=loginSchema.parse(req.body)
  const user=await User.findOne({email:data.email,role:audience}).select('+passwordHash')
  const valid=Boolean(user&&!user.disabled&&await verifyPassword(data.password,user.passwordHash))
  if(!valid||!user)throw new HttpError(401,'INVALID_CREDENTIALS','Email or password is incorrect.')
  await issueSession(user._id,res)
  await (audience==='admin'?adminLoginLimiter:studentLoginLimiter).resetFor(req)
  res.json({data:{user:publicUser(user)}})
}

router.post('/login',studentLoginLimiter.middleware,asyncRoute(async(req,res)=>signIn(req,res,'student')))
router.post('/admin/login',adminLoginLimiter.middleware,asyncRoute(async(req,res)=>signIn(req,res,'admin')))

router.post('/refresh',asyncRoute(async(req,res)=>{
  const raw=req.cookies?.[REFRESH_COOKIE]
  if(typeof raw!=='string'||!await rotateRefreshSession(raw,res)){clearSessionCookies(res);throw new HttpError(401,'SESSION_EXPIRED','Please sign in again.')}
  res.json({data:{refreshed:true}})
}))

router.post('/logout',requireAuth,asyncRoute(async(req,res)=>{
  await AuthSession.deleteOne({_id:req.auth!.sessionId,userId:req.auth!.userId})
  clearSessionCookies(res)
  res.json({data:{loggedOut:true}})
}))

router.get('/sessions',requireAuth,asyncRoute(async(req,res)=>{
  const sessions=await AuthSession.find({userId:req.auth!.userId,expiresAt:{$gt:new Date()}})
    .select('_id createdAt lastUsedAt expiresAt')
    .sort({lastUsedAt:-1})
    .lean()
  res.json({data:{sessions:sessions.map((session)=>({
    id:session._id.toString(),
    createdAt:session.createdAt,
    lastUsedAt:session.lastUsedAt,
    expiresAt:session.expiresAt,
    isCurrent:session._id.toString()===req.auth!.sessionId.toString(),
  }))}})
}))

router.delete('/sessions/:sessionId',requireAuth,asyncRoute(async(req,res)=>{
  const rawSessionId=req.params.sessionId
  const sessionId=Array.isArray(rawSessionId)?rawSessionId[0]:rawSessionId
  if(typeof sessionId!=='string'||!/^[a-f0-9]{24}$/i.test(sessionId))throw new HttpError(400,'SESSION_ID_INVALID','Session ID is invalid.')
  if(sessionId===req.auth!.sessionId.toString())throw new HttpError(400,'CURRENT_SESSION_PROTECTED','Use Sign out on this device to end your current session.')
  const removed=await AuthSession.findOneAndDelete({_id:sessionId,userId:req.auth!.userId,expiresAt:{$gt:new Date()}})
  if(!removed)throw new HttpError(404,'SESSION_NOT_FOUND','That active session could not be found.')
  res.json({data:{revoked:true}})
}))

router.post('/logout-all',requireAuth,asyncRoute(async(req,res)=>{
  await AuthSession.deleteMany({userId:req.auth!.userId})
  clearSessionCookies(res)
  res.json({data:{loggedOut:true,allSessionsEnded:true}})
}))

router.get('/me',requireAuth,asyncRoute(async(req,res)=>{
  const user=await User.findById(req.auth!.userId).lean()
  if(!user||user.disabled)throw new HttpError(401,'SESSION_INVALID','Please sign in again.')
  const profile=user.role==='student'?await StudentProfile.findOne({userId:user._id}).lean():null
  res.json({data:{user:publicUser(user),profile}})
}))

router.post('/forgot-password',forgotPasswordIpLimiter,forgotPasswordLimiter,asyncRoute(async(req,res)=>{
  const {email}=emailSchema.parse(req.body)
  if(!isMailerConfigured())throw new HttpError(503,'EMAIL_UNAVAILABLE','Password reset email is temporarily unavailable. Please try again later.')
  const user=await User.findOne({email,role:'student',disabled:false}).select('_id email').lean()
  if(user){
    const token=randomBytes(32).toString('base64url')
    const expiresAt=new Date(Date.now()+30*60*1000)
    const reset=await PasswordResetToken.create({userId:user._id,tokenHash:hashSecret(token),expiresAt})
    try{await sendPasswordResetEmail(user.email,token)}catch(error){await PasswordResetToken.deleteOne({_id:reset._id});req.log?.error({requestId:req.id,...getSmtpFailureMetadata(error)},'Password reset email delivery failed');throw new HttpError(503,'EMAIL_UNAVAILABLE','Password reset email is temporarily unavailable. Please try again later.')}
  }
  res.status(202).json({data:{message:'If the address is registered, password reset instructions will be sent.'}})
}))

router.post('/reset-password',resetPasswordIpLimiter,resetPasswordLimiter,asyncRoute(async(req,res)=>{
  const data=resetSchema.parse(req.body)
  const tokenHash=hashSecret(data.token)
  const reset=await PasswordResetToken.findOneAndUpdate({tokenHash,usedAt:null,expiresAt:{$gt:new Date()}},{$set:{usedAt:new Date()}},{returnDocument:'after'}).select('+tokenHash')
  if(!reset)throw new HttpError(400,'RESET_TOKEN_INVALID','This reset link is invalid or expired. Request a new one.')
  const passwordHash=await hashPassword(data.password)
  await User.updateOne({_id:reset.userId,role:'student'},{$set:{passwordHash}})
  await Promise.all([AuthSession.deleteMany({userId:reset.userId}),PasswordResetToken.deleteMany({userId:reset.userId,_id:{$ne:reset._id}})])
  clearSessionCookies(res)
  res.json({data:{passwordUpdated:true}})
}))

router.post('/change-password',requireAuth,asyncRoute(async(req,res)=>{
  const data=changePasswordSchema.parse(req.body)
  const user=await User.findById(req.auth!.userId).select('+passwordHash')
  if(!user||!await verifyPassword(data.currentPassword,user.passwordHash))throw new HttpError(400,'CURRENT_PASSWORD_INVALID','Current password is incorrect.')
  user.passwordHash=await hashPassword(data.newPassword)
  await user.save()
  await AuthSession.deleteMany({userId:user._id})
  clearSessionCookies(res)
  res.json({data:{passwordChanged:true,signInRequired:true}})
}))

export default router
