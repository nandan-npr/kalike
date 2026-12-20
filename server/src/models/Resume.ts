import { model, Schema, type InferSchemaType } from 'mongoose'

const resumeSchema=new Schema({
  userId:{type:Schema.Types.ObjectId,ref:'User',required:true,unique:true,index:true},
  storageKey:{type:String,required:true,select:false},
  originalName:{type:String,required:true,maxlength:200},
  mimeType:{type:String,enum:['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'],required:true},
  size:{type:Number,required:true,max:5*1024*1024},
  sha256:{type:String,required:true},
},{timestamps:true,versionKey:false})
export type ResumeDocument=InferSchemaType<typeof resumeSchema>
export const Resume=model('Resume',resumeSchema)
