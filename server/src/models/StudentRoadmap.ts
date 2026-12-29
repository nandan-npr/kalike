import { model, Schema, type InferSchemaType } from 'mongoose'

const studentRoadmapSchema=new Schema({
  studentId:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
  roadmapSlug:{type:String,required:true,index:true},
},{timestamps:true,versionKey:false})
studentRoadmapSchema.index({studentId:1,roadmapSlug:1},{unique:true})
export type StudentRoadmapDocument=InferSchemaType<typeof studentRoadmapSchema>
export const StudentRoadmap=model('StudentRoadmap',studentRoadmapSchema)
