import { Router } from 'express'
import multer from 'multer'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { JobListing } from '../models/JobListing.js'
import { HrContact } from '../models/HrContact.js'
import { EmployeeReferral } from '../models/EmployeeReferral.js'
import { writeAdminAudit } from '../services/audit.js'
import { prepareAdminSpreadsheet, toImportPreview, type ImportEntity, type JobImport, type HrImport, type ReferralImport } from '../services/adminSpreadsheetImport.js'

const router=Router()
const upload=multer({
 storage:multer.memoryStorage(),
 limits:{fileSize:5*1024*1024,files:1,fields:0,parts:1},
 fileFilter(_req,file,callback){
  if(file.originalname.toLowerCase().endsWith('.xlsx')){callback(null,true);return}
  callback(new HttpError(415,'IMPORT_XLSX_REQUIRED','Upload a modern .xlsx Excel workbook.'))
 },
})
router.use(requireAuth,requireRole('admin'))
function importEntity(value:string):ImportEntity{
 if(value==='jobs'||value==='hr'||value==='referrals')return value
 throw new HttpError(404,'IMPORT_ENTITY_NOT_FOUND','Choose jobs, HR contacts, or employee referrals.')
}
function getFile(req:import('express').Request){
 if(!req.file)throw new HttpError(400,'IMPORT_FILE_REQUIRED','Choose an Excel workbook before continuing.')
 return req.file
}
router.post('/:entity/preview',upload.single('file'),asyncRoute(async(req,res)=>{
 const entity=importEntity(routeParam(req.params.entity,'Import entity'))
 const file=getFile(req)
 const prepared=await prepareAdminSpreadsheet(file.buffer,file.originalname,entity)
 res.json({data:toImportPreview(prepared)})
}))
router.post('/:entity/commit',upload.single('file'),asyncRoute(async(req,res)=>{
 const entity=importEntity(routeParam(req.params.entity,'Import entity'))
 const file=getFile(req)
 const prepared=await prepareAdminSpreadsheet(file.buffer,file.originalname,entity)
 const inserted:number[]=[]
 let duplicates=prepared.summary.duplicates
 let failed=prepared.summary.invalid
 for(const row of prepared.rows){
  if(row.status!=='ready'||!row.data)continue
  try{
   const base={createdBy:req.auth!.userId,updatedBy:req.auth!.userId}
   if(entity==='jobs'){
    const data=row.data as JobImport
    await JobListing.create({...data,applyUrl:data.applicationUrl,sourceUrl:data.source,sourceUrls:[data.source],verificationDate:null,status:'active',published:false,...base})
   }else if(entity==='hr'){
    const data=row.data as HrImport
    await HrContact.create({...data,sourceUrl:data.verificationSource,sourceUrls:[data.verificationSource],verifiedAt:null,verificationDate:null,...base})
   }else{
    const data=row.data as ReferralImport
    await EmployeeReferral.create({...data,availability:'unavailable',verified:false,lastVerifiedAt:null,consentConfirmed:false,...base})
   }
   inserted.push(row.row)
  }catch(error){
   if((error as {code?:number})?.code===11000){duplicates++;row.status='duplicate';row.message='A matching unique record already exists.'}
   else{failed++;row.status='invalid';row.message='The database rejected this row. Check its values and try again.'}
  }
 }
 const resource=entity==='jobs'?'job':entity==='hr'?'hrContact':'employeeReferral'
 if(inserted.length>0)await writeAdminAudit(req,entity+'.import',resource,'',{inserted:inserted.length,duplicates,invalid:failed,fileName:file.originalname})
 res.status(200).json({data:{
  entity,fileName:file.originalname,
  summary:{totalRows:prepared.summary.totalRows,imported:inserted.length,duplicates,invalid:failed,notImported:prepared.summary.totalRows-inserted.length},
  previewRows:prepared.rows.slice(0,40).map(({sheet,row,status,message,display})=>({sheet,row,status,message,display})),
  safety:{verified:false,published:false,consentConfirmed:false,availability:'unavailable'},
 }})
}))
export default router
