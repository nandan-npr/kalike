import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'
import jwt, { type JwtPayload } from 'jsonwebtoken'
import mongoose from 'mongoose'
import { env } from '../config/env.js'
import { AuthSession } from '../models/AuthSession.js'
import { User } from '../models/User.js'
import { HttpError } from './errors.js'

export const ACCESS_COOKIE='kalike_access'
export const REFRESH_COOKIE='kalike_refresh'
const ACCESS_TTL_MS=15*60*1000
const REFRESH_TTL_MS=7*24*60*60*1000
const cookieBase={httpOnly:true,secure:env.NODE_ENV==='production',sameSite:'lax' as const}
export const sessionCookieOptions={...cookieBase,path:'/api/v1'}
export const refreshCookieOptions={...cookieBase,path:'/api/v1/auth'}

export const hashSecret=(value:string)=>createHash('sha256').update(value).digest('hex')
const equalHash=(a:string,b:string)=>{const left=Buffer.from(a),right=Buffer.from(b);return left.length===right.length&&timingSafeEqual(left,right)}

export async function issueSession(userId:mongoose.Types.ObjectId,res:import('express').Response,sessionId?:mongoose.Types.ObjectId):Promise<void>{
  const id=sessionId??new mongoose.Types.ObjectId()
  const refreshToken=`${id.toString()}.${randomBytes(48).toString('base64url')}`
  await AuthSession.create({_id:id,userId,refreshTokenHash:hashSecret(refreshToken),expiresAt:new Date(Date.now()+REFRESH_TTL_MS),lastUsedAt:new Date()})
  const accessToken=jwt.sign({sub:userId.toString(),sid:id.toString()},env.JWT_ACCESS_SECRET,{expiresIn:'15m',issuer:'kalike-api',audience:'kalike-app'})
  res.cookie(ACCESS_COOKIE,accessToken,{...sessionCookieOptions,maxAge:ACCESS_TTL_MS})
  res.cookie(REFRESH_COOKIE,refreshToken,{...refreshCookieOptions,maxAge:REFRESH_TTL_MS})
}

export function clearSessionCookies(res:import('express').Response):void{
  res.clearCookie(ACCESS_COOKIE,sessionCookieOptions)
  res.clearCookie(REFRESH_COOKIE,refreshCookieOptions)
}

export const requireAuth:RequestHandler=async(req,_res,next)=>{
  try{
    const raw=req.cookies?.[ACCESS_COOKIE]
    if(typeof raw!=='string')throw new HttpError(401,'AUTH_REQUIRED','Please sign in to continue.')
    const payload=jwt.verify(raw,env.JWT_ACCESS_SECRET,{issuer:'kalike-api',audience:'kalike-app'}) as JwtPayload
    if(typeof payload.sub!=='string'||typeof payload.sid!=='string'||!mongoose.isValidObjectId(payload.sub)||!mongoose.isValidObjectId(payload.sid))throw new HttpError(401,'INVALID_TOKEN','Please sign in again.')
    const [session,user]=await Promise.all([AuthSession.findOne({_id:payload.sid,userId:payload.sub,expiresAt:{$gt:new Date()}}).lean(),User.findById(payload.sub).select('_id role disabled').lean()])
    if(!session||!user||user.disabled)throw new HttpError(401,'SESSION_INVALID','Your session is no longer active.')
    req.auth={userId:user._id,sessionId:session._id,role:user.role as 'student'|'admin'}
    next()
  }catch(error){next(error)}
}

export const requireRole=(...roles:Array<'student'|'admin'>):RequestHandler=>(req,_res,next)=>{
  if(!req.auth){next(new HttpError(401,'AUTH_REQUIRED','Please sign in to continue.'));return}
  if(!roles.includes(req.auth.role)){next(new HttpError(403,'FORBIDDEN','You do not have permission to perform this action.'));return}
  next()
}

export async function rotateRefreshSession(raw:string,res:import('express').Response):Promise<boolean>{
  const [sessionId]=raw.split('.',2)
  if(!sessionId||!mongoose.isValidObjectId(sessionId))return false
  const tokenHash=hashSecret(raw)
  const session=await AuthSession.findById(sessionId).select('+refreshTokenHash')
  if(!session||!equalHash(session.refreshTokenHash,tokenHash)||session.expiresAt<=new Date())return false
  const nextToken=`${session._id.toString()}.${randomBytes(48).toString('base64url')}`
  const updated=await AuthSession.findOneAndUpdate({_id:session._id,refreshTokenHash:tokenHash,expiresAt:{$gt:new Date()}},{refreshTokenHash:hashSecret(nextToken),expiresAt:new Date(Date.now()+REFRESH_TTL_MS),lastUsedAt:new Date()},{returnDocument:'after'})
  if(!updated)return false
  const user=await User.findById(updated.userId).select('_id disabled').lean()
  if(!user||user.disabled){await AuthSession.deleteOne({_id:updated._id});return false}
  const accessToken=jwt.sign({sub:user._id.toString(),sid:updated._id.toString()},env.JWT_ACCESS_SECRET,{expiresIn:'15m',issuer:'kalike-api',audience:'kalike-app'})
  res.cookie(ACCESS_COOKIE,accessToken,{...sessionCookieOptions,maxAge:ACCESS_TTL_MS})
  res.cookie(REFRESH_COOKIE,nextToken,{...refreshCookieOptions,maxAge:REFRESH_TTL_MS})
  return true
}
