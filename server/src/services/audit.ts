import type { Request } from 'express'
import mongoose from 'mongoose'
import { AuditLog } from '../models/AuditLog.js'

export async function writeAdminAudit(req:Request,action:string,resourceType:string,resourceId:string,metadata:Record<string,unknown>={}):Promise<void>{
  if(!req.auth)return
  await AuditLog.create({actorId:req.auth.userId,action,resourceType,resourceId,metadata,ipAddress:req.ip??'',userAgent:req.get('user-agent')??''})
}

export async function getAdminCounts(){
  const {JobListing}=await import('../models/JobListing.js')
  const {HrContact}=await import('../models/HrContact.js')
  const {EmployeeReferral}=await import('../models/EmployeeReferral.js')
  const [jobs,publishedJobs,contacts,verifiedContacts,referrals,availableReferrals]=await Promise.all([JobListing.countDocuments(),JobListing.countDocuments({published:true,verificationDate:{$ne:null},status:'active'}),HrContact.countDocuments(),HrContact.countDocuments({verifiedAt:{$ne:null}}),EmployeeReferral.countDocuments(),EmployeeReferral.countDocuments({availability:'open',verified:true,consentConfirmed:true})])
  return {jobs,publishedJobs,contacts,verifiedContacts,referrals,availableReferrals}
}

export const auditResourceId=(value:mongoose.Types.ObjectId|string)=>value.toString()
