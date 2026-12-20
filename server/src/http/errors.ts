import type { ErrorRequestHandler, RequestHandler } from 'express'
import { ZodError } from 'zod'
import { MulterError } from 'multer'

export class HttpError extends Error {
  constructor(public status:number,public code:string,message:string,public details?:unknown){super(message);this.name='HttpError'}
}
export const routeParam=(value:string|string[]|undefined,label:string):string=>{
  if(typeof value!=='string'||value.length===0)throw new HttpError(400,'INVALID_PARAMETER',`${label} is invalid.`)
  return value
}
export const asyncRoute=(handler:(req:Parameters<RequestHandler>[0],res:Parameters<RequestHandler>[1])=>Promise<unknown>):RequestHandler=>(req,res,next)=>{void handler(req,res).catch(next)}

export const notFoundHandler:RequestHandler=(req,_res,next)=>next(new HttpError(404,'NOT_FOUND',`Route ${req.method} ${req.path} was not found.`))

export const errorHandler:ErrorRequestHandler=(error,req,res,_next)=>{
  if(error instanceof ZodError){res.status(422).json({error:{code:'VALIDATION_ERROR',message:'Please check the submitted fields.',details:error.issues.map((issue)=>({path:issue.path.join('.'),message:issue.message}))}});return}
  if(error instanceof MulterError){const status=error.code==='LIMIT_FILE_SIZE'?413:400;res.status(status).json({error:{code:error.code,message:error.code==='LIMIT_FILE_SIZE'?'File must be 5 MB or smaller.':'Invalid file upload.'}});return}
  if(error?.code===11000){res.status(409).json({error:{code:'DUPLICATE_RECORD',message:'A record with these details already exists.'}});return}
  if(error instanceof HttpError){res.status(error.status).json({error:{code:error.code,message:error.message,...(error.details?{details:error.details}:{})}});return}
  if(error?.name==='JsonWebTokenError'||error?.name==='TokenExpiredError'){res.status(401).json({error:{code:'INVALID_TOKEN',message:'Authentication is required.'}});return}
  req.log?.error({err:error,requestId:req.id},'Unhandled request error')
  res.status(500).json({error:{code:'INTERNAL_ERROR',message:'An unexpected server error occurred.'}})
}
