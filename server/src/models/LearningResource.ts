import { model, Schema, type InferSchemaType } from 'mongoose'

const learningResourceSchema=new Schema({
  canonicalTopicId:{type:String,required:true,index:true},
  kind:{type:String,enum:['documentation','youtube','tutorial'],required:true},
  label:{type:String,required:true,maxlength:180},url:{type:String,required:true},
  active:{type:Boolean,default:true},
},{timestamps:true,versionKey:false})
learningResourceSchema.index({canonicalTopicId:1,url:1},{unique:true})
export type LearningResourceDocument=InferSchemaType<typeof learningResourceSchema>
export const LearningResource=model('LearningResource',learningResourceSchema)
