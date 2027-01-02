import cors from 'cors'
import type { RequestHandler } from 'express'
import helmet from 'helmet'
import { allowedOrigins, env } from '../config/env.js'
import { HttpError } from './errors.js'

export const securityHeaders=helmet({crossOriginResourcePolicy:{policy:'same-site'},contentSecurityPolicy:{directives:{...helmet.contentSecurityPolicy.getDefaultDirectives(),'img-src':["'self'",'data:'],'connect-src':["'self'",...allowedOrigins]}}})
export const corsMiddleware=cors({origin(origin,callback){callback(null,!origin||allowedOrigins.includes(origin))},credentials:true,methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'],allowedHeaders:['Content-Type','X-Requested-With'],exposedHeaders:['Retry-After','Content-Disposition']})

function isSameRequestOrigin(origin:string,req:Parameters<RequestHandler>[0]):boolean{
  const host=req.get('host')
  if(!host)return false
  return origin===`${req.protocol}://${host}`
}

export const browserOriginGuard:RequestHandler=(req,_res,next)=>{
  if(['GET','HEAD','OPTIONS'].includes(req.method)){next();return}
  const origin=req.get('origin')
  const isAllowedOrigin=Boolean(origin&&(allowedOrigins.includes(origin)||isSameRequestOrigin(origin,req)))
  if(origin&&!isAllowedOrigin){next(new HttpError(403,'ORIGIN_NOT_ALLOWED','This browser origin is not allowed.'));return}
  if(env.NODE_ENV==='production'&&!origin){next(new HttpError(403,'ORIGIN_REQUIRED','A valid browser origin is required.'));return}
  next()
}
