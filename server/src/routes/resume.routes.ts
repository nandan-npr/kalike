import { Router } from 'express'
import multer from 'multer'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError } from '../http/errors.js'
import { deleteResumeForOwner, getResumeForOwner, storeResume } from '../services/resumeStorage.js'

const router=Router()
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1},fileFilter(_req,file,callback){const ext=file.originalname.toLowerCase().split('.').pop();if(ext==='pdf'||ext==='docx'){callback(null,true);return}callback(new HttpError(415,'RESUME_TYPE_INVALID','Upload a PDF or DOCX file.'))}})
router.use(requireAuth,requireRole('student'))

router.get('/me',asyncRoute(async(req,res)=>{
  const {resume}=await getResumeForOwner(req.auth!.userId)
  res.json({data:{id:resume._id.toString(),fileName:resume.originalName,mimeType:resume.mimeType,size:resume.size,updatedAt:resume.updatedAt}})
}))
router.post('/',upload.single('resume'),asyncRoute(async(req,res)=>{
  if(!req.file)throw new HttpError(400,'RESUME_REQUIRED','Choose a PDF or DOCX resume file.')
  res.status(201).json({data:await storeResume(req.auth!.userId,req.file)})
}))
router.get('/me/download',asyncRoute(async(req,res)=>{
  const {resume,buffer}=await getResumeForOwner(req.auth!.userId)
  res.setHeader('Content-Type',resume.mimeType)
  res.setHeader('Content-Length',buffer.length)
  res.setHeader('Content-Disposition',`attachment; filename="${resume.originalName.replace(/["\\\r\n]/g,'_')}"`)
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.send(buffer)
}))
router.delete('/me',asyncRoute(async(req,res)=>{await deleteResumeForOwner(req.auth!.userId);res.json({data:{deleted:true}})}))

export default router
