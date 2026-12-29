import express from 'express'
import cookieParser from 'cookie-parser'
import { pinoHttp } from 'pino-http'
import { randomUUID } from 'node:crypto'
import { rateLimit } from 'express-rate-limit'
import { env } from './config/env.js'
import { connectDatabase } from './config/database.js'
import { createSharedRateLimitStore } from './http/sharedRateLimitStore.js'
import { errorHandler, HttpError, notFoundHandler } from './http/errors.js'
import { browserOriginGuard, corsMiddleware, securityHeaders } from './http/security.js'
import adminRoutes from './routes/admin.routes.js'
import authRoutes from './routes/auth.routes.js'
import contactRoutes from './routes/contact.routes.js'
import hrRoutes from './routes/hr.routes.js'
import jobRoutes from './routes/jobs.routes.js'
import profileRoutes from './routes/profile.routes.js'
import progressRoutes from './routes/progress.routes.js'
import studyRoutes from './routes/study.routes.js'
import referralRoutes from './routes/referrals.routes.js'
import employeeLeadRoutes from './routes/employeeLeads.routes.js'
import adminImportRoutes from './routes/adminImport.routes.js'
import resumeRoutes from './routes/resume.routes.js'
import roadmapRoutes from './routes/roadmaps.routes.js'
import { CareerRoadmap, SkillRoadmap } from './models/Roadmap.js'

const app=express()
app.disable('x-powered-by')
if(env.NODE_ENV==='production')app.set('trust proxy',1)
app.use(securityHeaders)
app.use(corsMiddleware)
app.use(browserOriginGuard)
app.use(pinoHttp({genReqId:(req)=>req.headers['x-request-id']?.toString().slice(0,100)??randomUUID(),redact:['req.headers.cookie','req.headers.authorization','req.headers.x-vercel-oidc-token','req.headers.x-vercel-proxy-signature','res.headers.set-cookie'],autoLogging:env.NODE_ENV!=='test',customLogLevel(_req,res,error){if(error||res.statusCode>=500)return 'error';if(res.statusCode>=400)return 'warn';return 'info'}}))
app.get('/api/v1/health/live',(_req,res)=>res.status(200).json({data:{status:'ok'}}))
app.use((req,_res,next)=>{
  if(CareerRoadmap.db.readyState===1&&SkillRoadmap.db.readyState===1){next();return}
  void connectDatabase().then(()=>next(),(error:unknown)=>{
    const errorName=error instanceof Error?error.name:'UnknownError'
    req.log?.error({databaseConnectionErrorName:errorName,requestId:req.id},'KALIKE database connection failed')
    next(new HttpError(503,'DATABASE_UNAVAILABLE','The service is temporarily unavailable.'))
  })
})
app.use(express.json({limit:'1mb',strict:true}))
app.use(express.urlencoded({extended:false,limit:'32kb'}))
app.use(cookieParser())

const globalLimiter=rateLimit({windowMs:15*60*1000,limit:150_000,store:createSharedRateLimitStore('global',15*60*1000),standardHeaders:'draft-8',legacyHeaders:false,handler(_req,res){res.status(429).json({error:{code:'RATE_LIMITED',message:'Too many requests. Please try again later.'}})}})
app.use('/api/v1',globalLimiter)
app.get('/api/v1/health',(_req,res)=>{
  const dbReady=CareerRoadmap.db.readyState===1&&SkillRoadmap.db.readyState===1
  res.status(dbReady?200:503).json({data:{status:dbReady?'ok':'unavailable',database:dbReady?'connected':'disconnected',databaseName:'kalike'}})
})
app.use('/api/v1/auth',authRoutes)
app.use('/api/v1/contact',contactRoutes)
app.use('/api/v1/profiles',profileRoutes)
app.use('/api/v1/resumes',resumeRoutes)
app.use('/api/v1/roadmaps',roadmapRoutes)
app.use('/api/v1/progress',progressRoutes)
app.use('/api/v1/study',studyRoutes)
app.use('/api/v1/jobs',jobRoutes)
app.use('/api/v1/hr',hrRoutes)
app.use('/api/v1/referrals',referralRoutes)
app.use('/api/v1/employee-leads',employeeLeadRoutes)
app.use('/api/v1/imports',adminImportRoutes)
app.use('/api/v1/admin',adminRoutes)
app.use('/api/v1',notFoundHandler)
app.use((error:unknown,req:express.Request,res:express.Response,next:express.NextFunction)=>{
  if(error instanceof SyntaxError&&'body' in error){next(new HttpError(400,'INVALID_JSON','Request body must be valid JSON.'));return}
  errorHandler(error,req,res,next)
})

export default app
