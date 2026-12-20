import { model, Schema, type InferSchemaType } from 'mongoose'

const studentTopicProgressSchema=new Schema({
  studentId:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
  canonicalTopicId:{type:String,required:true,index:true},
  status:{type:String,enum:['locked','available','in-progress','completed'],required:true},
},{timestamps:true,versionKey:false})
studentTopicProgressSchema.index({studentId:1,canonicalTopicId:1},{unique:true})
export type StudentTopicProgressDocument=InferSchemaType<typeof studentTopicProgressSchema>
export const StudentTopicProgress=model('StudentTopicProgress',studentTopicProgressSchema)
