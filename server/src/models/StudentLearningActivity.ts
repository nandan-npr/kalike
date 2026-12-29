import { model, Schema, type InferSchemaType } from 'mongoose'

const studentLearningActivitySchema=new Schema({
  studentId:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
  canonicalTopicId:{type:String,required:true,index:true},
  roadmapSlug:{type:String,default:null,index:true},
  kind:{type:String,enum:['topic-started','topic-completed','progress-updated'],required:true},
  status:{type:String,enum:['locked','available','in-progress','completed'],required:true},
},{timestamps:true,versionKey:false})
studentLearningActivitySchema.index({studentId:1,createdAt:-1})
export type StudentLearningActivityDocument=InferSchemaType<typeof studentLearningActivitySchema>
export const StudentLearningActivity=model('StudentLearningActivity',studentLearningActivitySchema)
