import { model, Schema, type InferSchemaType } from 'mongoose'

const auditLogSchema=new Schema({
  actorId:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
  action:{type:String,required:true,index:true},resourceType:{type:String,required:true},resourceId:{type:String,default:''},
  metadata:{type:Schema.Types.Mixed,default:{}},ipAddress:{type:String,default:''},userAgent:{type:String,default:''},
},{timestamps:true,versionKey:false})
export type AuditLogDocument=InferSchemaType<typeof auditLogSchema>
export const AuditLog=model('AuditLog',auditLogSchema)
