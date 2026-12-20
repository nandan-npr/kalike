import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { del, get, put } from '@vercel/blob'
import yauzl from 'yauzl'
import type { Express } from 'express'
import mongoose from 'mongoose'
import { env } from '../config/env.js'
import { HttpError } from '../http/errors.js'
import { Resume } from '../models/Resume.js'
import { StudentProfile } from '../models/StudentProfile.js'

const MAX_BYTES=5*1024*1024
const storageRoot=resolve(env.PRIVATE_UPLOAD_DIR)
const getPrivatePath=(key:string)=>join(storageRoot,key)
const usesVercelBlob=env.RESUME_STORAGE==='vercel-blob'

function ensureBlobStorageConfigured():void{
  if(!process.env.BLOB_STORE_ID&&!process.env.BLOB_READ_WRITE_TOKEN)throw new HttpError(503,'RESUME_STORAGE_UNAVAILABLE','Private resume storage is not configured.')
}

async function storeResumeFile(key:string,buffer:Buffer,mimeType:string):Promise<string>{
  if(usesVercelBlob){
    ensureBlobStorageConfigured()
    const blob=await put(key,buffer,{access:'private',contentType:mimeType,addRandomSuffix:false})
    return blob.pathname
  }
  await mkdir(storageRoot,{recursive:true,mode:0o700})
  await writeFile(getPrivatePath(key),buffer,{flag:'wx',mode:0o600})
  return key
}

async function readResumeFile(key:string):Promise<Buffer|null>{
  if(usesVercelBlob){
    ensureBlobStorageConfigured()
    const blob=await get(key,{access:'private'})
    if(!blob||blob.statusCode!==200||!blob.stream)return null
    return Buffer.from(await new Response(blob.stream).arrayBuffer())
  }
  return readFile(getPrivatePath(key)).catch(()=>null)
}

async function removeResumeFile(key:string):Promise<void>{
  if(usesVercelBlob){
    ensureBlobStorageConfigured()
    await del(key)
    return
  }
  await rm(getPrivatePath(key),{force:true})
}
// Control characters are removed so the name stays safe in Content-Disposition.
// eslint-disable-next-line no-control-regex
const safeName=(value:string)=>value.replace(/[\\/\u0000-\u001f\u007f]/g,'_').replace(/[^\p{L}\p{N}._ ()-]/gu,'_').slice(0,180)||'resume'

async function isValidDocx(buffer:Buffer):Promise<boolean>{
  if(buffer.length<30||buffer[0]!==0x50||buffer[1]!==0x4b)return false
  return new Promise((resolvePromise)=>{
    const entries=new Set<string>()
    let done=false
    const finish=(result:boolean)=>{if(done)return;done=true;resolvePromise(result)}
    yauzl.fromBuffer(buffer,{lazyEntries:true,autoClose:true,decodeStrings:true},(error,zip)=>{
      if(error||!zip){finish(false);return}
      zip.on('error',()=>finish(false))
      zip.on('entry',(entry)=>{
        if(entry.fileName==='[Content_Types].xml'||entry.fileName==='word/document.xml')entries.add(entry.fileName)
        zip.readEntry()
      })
      zip.on('end',()=>finish(entries.has('[Content_Types].xml')&&entries.has('word/document.xml')))
      zip.readEntry()
    })
  })
}

export async function validateResumeFile(file:Express.Multer.File):Promise<'application/pdf'|'application/vnd.openxmlformats-officedocument.wordprocessingml.document'>{
  if(!file||file.size<8||file.size>MAX_BYTES)throw new HttpError(413,'RESUME_SIZE_INVALID','Resume must be larger than 8 bytes and no larger than 5 MB.')
  const ext=file.originalname.toLowerCase().split('.').pop()
  if(ext==='pdf'&&file.buffer.subarray(0,5).toString('ascii')==='%PDF-')return 'application/pdf'
  if(ext==='docx'&&await isValidDocx(file.buffer))return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  throw new HttpError(415,'RESUME_SIGNATURE_INVALID','Upload a valid PDF or DOCX file.')
}

export async function storeResume(userId:mongoose.Types.ObjectId,file:Express.Multer.File){
  const mimeType=await validateResumeFile(file)
  const ext=mimeType==='application/pdf'?'pdf':'docx'
  const storageKey=`${randomUUID()}.${ext}`
  const storedKey=await storeResumeFile(storageKey,file.buffer,mimeType)
  try{
    const existing=await Resume.findOne({userId}).select('+storageKey')
    const data={storageKey:storedKey,originalName:safeName(file.originalname),mimeType,size:file.size,sha256:createHash('sha256').update(file.buffer).digest('hex')}
    const resume=existing?Object.assign(existing,data):new Resume({userId,...data})
    await resume.save()
    await StudentProfile.updateOne({userId},{$set:{resumeId:resume._id}})
    if(existing?.storageKey&&existing.storageKey!==storedKey)await removeResumeFile(existing.storageKey)
    return {id:resume._id.toString(),fileName:resume.originalName,mimeType:resume.mimeType,size:resume.size,updatedAt:resume.updatedAt}
  }catch(error){await removeResumeFile(storedKey).catch(()=>undefined);throw error}
}

export async function getResumeForOwner(userId:mongoose.Types.ObjectId){
  const resume=await Resume.findOne({userId}).select('+storageKey')
  if(!resume)throw new HttpError(404,'RESUME_NOT_FOUND','No resume is available for this account.')
  const buffer=await readResumeFile(resume.storageKey)
  if(!buffer)throw new HttpError(404,'RESUME_FILE_MISSING','The private resume file is unavailable.')
  return {resume,buffer}
}

export async function deleteResumeForOwner(userId:mongoose.Types.ObjectId):Promise<void>{
  const resume=await Resume.findOneAndDelete({userId}).select('+storageKey')
  if(!resume)return
  await Promise.all([removeResumeFile(resume.storageKey),StudentProfile.updateOne({userId},{$set:{resumeId:null}})])
}

export async function readStoredFile(storageKey:string):Promise<Buffer>{
  if(!/^[0-9a-f-]{36}\.(pdf|docx)$/i.test(storageKey))throw new HttpError(404,'RESUME_NOT_FOUND','Resume file not found.')
  const buffer=await readResumeFile(storageKey)
  if(!buffer)throw new HttpError(404,'RESUME_FILE_MISSING','The private resume file is unavailable.')
  return buffer
}

export function privateDirectoryForDiagnostics():string{return dirname(storageRoot)}
